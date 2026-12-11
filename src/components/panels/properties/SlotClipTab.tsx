import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { layerPlaybackManager, type LayerTransitionInfo } from '../../../services/layerPlaybackManager';
import { getSlotGridLabel, getSlotLayerIndex } from '../../../stores/mediaStore/slotGridGeometry';
import { useMediaStore } from '../../../stores/mediaStore';
import type { Composition, SlotClipSettings } from '../../../stores/mediaStore';
import {
  DEFAULT_SLOT_TRANSITION_SECONDS,
  MAX_SLOT_TRANSITION_SECONDS,
  normalizeSlotClipSettings,
  resolveSlotTransitionSeconds,
} from '../../../stores/mediaStore/slices/slotClipSettingsModel';
import type { SerializableClip, TimelineSourceType, TimelineTrack } from '../../../types';
import { ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { SlotClipKnobs } from './SlotClipKnobs';
import { t } from '../../../i18n';

const MIN_SLOT_WINDOW_SECONDS = 0.05;

interface SlotClipTabProps {
  composition: Composition;
  slotIndex: number;
}

interface SlotTimelineRow {
  id: string;
  name: string;
  type: TimelineTrack['type'];
  clips: SerializableClip[];
}

const SOURCE_LABELS: Partial<Record<TimelineSourceType, string>> = {
  video: t('Video'),
  audio: t('Audio'),
  image: t('Image'),
  text: t('Text'),
  solid: t('Solid'),
  model: '3D',
  camera: t('Camera'),
  'gaussian-avatar': t('Avatar'),
  'gaussian-splat': t('Splat'),
  'splat-effector': t('Effector'),
  'math-scene': t('Math'),
  flock: t('Flock'),
  lottie: t('Lottie'),
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, seconds);
  const mins = Math.floor(safeSeconds / 60);
  const secs = Math.floor(safeSeconds % 60);
  const tenths = Math.floor((safeSeconds % 1) * 10);
  if (mins > 0) {
    return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
  }
  return `${secs}.${tenths}s`;
}

/** How long the finished crossfade stays in the Range before it fades away. */
const TRANSITION_HOLD_MS = 450;

interface SlotTransitionView {
  /** The slot this view belongs to; a view left over from another slot is not shown. */
  compositionId: string;
  /** 'in': this slot fades in; 'out': this slot fades out (replaced or its layer cleared). */
  direction: 'in' | 'out';
  progress: number;
  durationMs: number;
  loading: boolean;
  /** The slot on the other side of the crossfade, if any. */
  otherCompositionId: string | null;
  done: boolean;
}

function toTransitionView(info: LayerTransitionInfo | null, compositionId: string): SlotTransitionView | null {
  if (!info) return null;
  const fadingIn = info.compositionId === compositionId;
  if (!fadingIn && !info.outgoingCompositionIds.includes(compositionId)) return null;
  return {
    compositionId,
    direction: fadingIn ? 'in' : 'out',
    progress: info.progress,
    durationMs: info.durationMs,
    loading: info.loading,
    otherCompositionId: fadingIn ? (info.outgoingCompositionIds[0] ?? null) : info.compositionId,
    done: false,
  };
}

function getTrackLabel(track: TimelineTrack, index: number): string {
  const letter = track.type === 'audio' ? 'A' : 'V';
  return `${letter}${index + 1}`;
}

function getClipType(clip: SerializableClip): TimelineSourceType {
  return clip.sourceType ?? 'video';
}

function getClipLabel(clip: SerializableClip): string {
  return SOURCE_LABELS[getClipType(clip)] ?? getClipType(clip);
}

function getPercent(time: number, duration: number): number {
  return duration <= 0 ? 0 : clamp((time / duration) * 100, 0, 100);
}

function getClipWidthPercent(clip: SerializableClip, duration: number): number {
  const start = clamp(clip.startTime, 0, duration);
  const end = clamp(clip.startTime + Math.max(clip.duration, 0), 0, duration);
  return Math.max(0.6, getPercent(end - start, duration));
}

function buildRows(tracks: TimelineTrack[], clips: SerializableClip[]): SlotTimelineRow[] {
  const trackIds = new Set(tracks.map(track => track.id));
  const rows = tracks
    .filter(track => track.visible !== false)
    .map((track, index) => ({
      id: track.id,
      name: track.name || getTrackLabel(track, index),
      type: track.type,
      clips: clips
        .filter(clip => clip.trackId === track.id)
        .toSorted((a, b) => a.startTime - b.startTime),
    }));

  const orphanClips = clips
    .filter(clip => !trackIds.has(clip.trackId))
    .toSorted((a, b) => a.startTime - b.startTime);

  if (orphanClips.length > 0) {
    rows.push({
      id: '__orphan__',
      name: t('Clips'),
      type: 'video',
      clips: orphanClips,
    });
  }

  return rows;
}

export function SlotClipTab({ composition, slotIndex }: SlotClipTabProps) {
  const slotClipSettings = useMediaStore(state => state.slotClipSettings[composition.id]);
  const activeLayerSlots = useMediaStore(state => state.activeLayerSlots);
  const updateSlotClipSettings = useMediaStore(state => state.updateSlotClipSettings) as (
    compositionId: string,
    duration: number,
    updates: Partial<SlotClipSettings>
  ) => void;
  const activateOnLayer = useMediaStore(state => state.activateOnLayer) as (compositionId: string, layerIndex: number) => void;

  const layerIndex = getSlotLayerIndex(slotIndex);
  const duration = Math.max(composition.duration || composition.timelineData?.duration || 0, MIN_SLOT_WINDOW_SECONDS);
  const settings = useMemo(
    () => normalizeSlotClipSettings(duration, slotClipSettings),
    [duration, slotClipSettings]
  );
  const isLayerActive = activeLayerSlots[layerIndex] === composition.id;

  const timelineRef = useRef<HTMLDivElement>(null);
  const [draggingEdge, setDraggingEdge] = useState<'in' | 'out' | null>(null);
  const [playback, setPlayback] = useState<{
    currentTime: number;
    playbackState: 'playing' | 'paused' | 'stopped';
  }>({
    currentTime: settings.trimIn,
    playbackState: 'stopped',
  });

  const [transitionState, setTransition] = useState<SlotTransitionView | null>(null);
  const transition = transitionState?.compositionId === composition.id ? transitionState : null;
  const otherTransitionName = useMediaStore(state => (
    transition?.otherCompositionId
      ? state.compositions.find(comp => comp.id === transition.otherCompositionId)?.name ?? null
      : null
  ));

  const rows = useMemo(() => {
    const timelineData = composition.timelineData;
    return buildRows(timelineData?.tracks ?? [], timelineData?.clips ?? []);
  }, [composition.timelineData]);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const info = layerPlaybackManager.getLayerPlaybackInfo(layerIndex);
      if (info && info.compositionId === composition.id) {
        setPlayback((current) => {
          if (
            Math.abs(current.currentTime - info.currentTime) < 0.01 &&
            current.playbackState === info.playbackState
          ) {
            return current;
          }

          return {
            currentTime: info.currentTime,
            playbackState: info.playbackState,
          };
        });
      } else {
        setPlayback((current) => {
          if (
            Math.abs(current.currentTime - settings.trimIn) < 0.01 &&
            current.playbackState === 'stopped'
          ) {
            return current;
          }

          return {
            currentTime: settings.trimIn,
            playbackState: 'stopped',
          };
        });
      }

      // A crossfade into or out of this slot shows over the Range; when it ends it is
      // marked done and fades away (see the effect below).
      const next = toTransitionView(layerPlaybackManager.getLayerTransition(layerIndex), composition.id);
      setTransition((current) => {
        if (!next) {
          if (!current || current.done) return current;
          return { ...current, progress: 1, loading: false, done: true };
        }
        if (
          current && !current.done &&
          current.compositionId === next.compositionId &&
          current.direction === next.direction &&
          current.loading === next.loading &&
          current.otherCompositionId === next.otherCompositionId &&
          Math.abs(current.progress - next.progress) < 0.004
        ) {
          return current;
        }
        return next;
      });

      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [composition.id, layerIndex, settings.trimIn]);

  useEffect(() => {
    if (!transition?.done) return undefined;
    const timer = window.setTimeout(() => {
      setTransition((current) => (current?.done ? null : current));
    }, TRANSITION_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [transition?.done]);


  const getTimeFromClientX = useCallback((clientX: number) => {
    const rect = timelineRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return 0;
    }

    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return ratio * duration;
  }, [duration]);

  const updateTrimFromPointer = useCallback((edge: 'in' | 'out', clientX: number) => {
    const time = getTimeFromClientX(clientX);
    if (edge === 'in') {
      updateSlotClipSettings(composition.id, duration, { trimIn: time });
      return;
    }

    updateSlotClipSettings(composition.id, duration, { trimOut: time });
  }, [composition.id, duration, getTimeFromClientX, updateSlotClipSettings]);

  useEffect(() => {
    if (!draggingEdge) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      updateTrimFromPointer(draggingEdge, event.clientX);
    };

    const handlePointerUp = () => {
      setDraggingEdge(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [draggingEdge, updateTrimFromPointer]);

  const handleLaunch = useCallback(() => {
    const launchTime = settings.trimIn;

    if (!isLayerActive) {
      activateOnLayer(composition.id, layerIndex);
    }

    layerPlaybackManager.activateLayer(layerIndex, composition.id, launchTime, { slotIndex });
    setPlayback({
      currentTime: launchTime,
      playbackState: 'playing',
    });
  }, [activateOnLayer, composition.id, isLayerActive, layerIndex, settings.trimIn, slotIndex]);

  const handlePause = useCallback(() => {
    if (!isLayerActive) {
      return;
    }

    layerPlaybackManager.pauseLayer(layerIndex);
  }, [isLayerActive, layerIndex]);

  const handleStop = useCallback(() => {
    if (!isLayerActive) {
      setPlayback({
        currentTime: settings.trimIn,
        playbackState: 'stopped',
      });
      return;
    }

    layerPlaybackManager.stopLayer(layerIndex);
  }, [isLayerActive, layerIndex, settings.trimIn]);

  const trimInPercent = getPercent(settings.trimIn, duration);
  const trimOutPercent = getPercent(settings.trimOut, duration);
  const rangeWidthPercent = Math.max(0, trimOutPercent - trimInPercent);
  const playheadPercent = getPercent(playback.currentTime, duration);
  const slotLabel = useMemo(() => getSlotGridLabel(slotIndex), [slotIndex]);
  const currentWithinRange = clamp(
    ((playback.currentTime - settings.trimIn) / Math.max(settings.trimOut - settings.trimIn, MIN_SLOT_WINDOW_SECONDS)) * 100,
    0,
    100
  );

  return (
    <div className="properties-tab-content slot-clip-tab">
      <div className="properties-section slot-clip-summary">
        <div className="slot-clip-summary-row">
          <div className="slot-clip-summary-title">
            <h4>{t('Slot')}</h4>
            <div className="slot-clip-title">{composition.name}</div>
          </div>
          <div className="slot-clip-slot-badge">{slotLabel}</div>
        </div>
        <div className="slot-clip-summary-meta">
          <span className={isLayerActive ? 'slot-clip-status-active' : undefined}>
            {isLayerActive ? t('Active') : t('Loaded')}
          </span>
          <span>{playback.playbackState}</span>
          <span>{formatTime(playback.currentTime)} / {formatTime(duration)}</span>
        </div>
      </div>

      <div className="properties-section">
        <h4>{t('Transport')}</h4>
        <div className="slot-clip-transport">
          <button type="button" className="slot-clip-transport-btn primary" onClick={handleLaunch}>
            {isLayerActive ? t('Restart') : t('Launch')}
          </button>
          <button
            type="button"
            className="slot-clip-transport-btn"
            onClick={handlePause}
            disabled={!isLayerActive || playback.playbackState !== 'playing'}
          >
            {t('Pause')}
          </button>
          <button type="button" className="slot-clip-transport-btn" onClick={handleStop}>
            {t('Stop')}
          </button>
        </div>
      </div>

      <div className="properties-section">
        <div className="slot-clip-section-header">
          <h4>{t('Range')}</h4>
          <span>{formatTime(settings.trimOut - settings.trimIn)}</span>
        </div>
        <div className="slot-clip-timeline-shell">
          <div className="slot-clip-ruler" aria-hidden="true">
            <span>0.0s</span>
            <span>{formatTime(duration / 2)}</span>
            <span>{formatTime(duration)}</span>
          </div>
          <div className="slot-clip-track-stack" ref={timelineRef}>
            {rows.length > 0 ? (
              rows.map((row, rowIndex) => (
                <div className="slot-clip-track-row" key={row.id}>
                  <div className={`slot-clip-track-label slot-clip-track-label-${row.type}`}>
                    {row.type === 'audio' ? 'A' : 'V'}{rowIndex + 1}
                  </div>
                  <div className="slot-clip-track-lane" title={row.name}>
                    {row.clips.map((clip) => {
                      const left = getPercent(clip.startTime, duration);
                      const width = getClipWidthPercent(clip, duration);
                      const clipType = getClipType(clip);
                      return (
                        <div
                          key={clip.id}
                          className={`slot-clip-clip slot-clip-clip-${clipType}`}
                          style={{
                            left: `${left}%`,
                            width: `${width}%`,
                          }}
                          title={`${clip.name} (${getClipLabel(clip)})`}
                        >
                          <span>{getClipLabel(clip)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="slot-clip-empty-timeline">{t('No timeline clips')}</div>
            )}

            <div className="slot-clip-trim-mask slot-clip-trim-mask-left" style={{ width: `${trimInPercent}%` }} />
            <div className="slot-clip-trim-mask slot-clip-trim-mask-right" style={{ left: `${trimOutPercent}%` }} />
            <div
              className="slot-clip-range-window"
              style={{
                left: `${trimInPercent}%`,
                width: `${rangeWidthPercent}%`,
              }}
            />
            <div
              className="slot-clip-range-progress"
              style={{
                left: `${trimInPercent}%`,
                width: `${(rangeWidthPercent * currentWithinRange) / 100}%`,
              }}
            />
            <div className="slot-clip-playhead" style={{ left: `${playheadPercent}%` }} />
            {transition && (
              <div
                className={`slot-clip-transition slot-clip-transition-${transition.direction}${transition.done ? ' done' : ''}`}
                role="status"
                aria-live="polite"
              >
                <div className="slot-clip-transition-fill" style={{ width: `${transition.progress * 100}%` }} />
                <div className="slot-clip-transition-label">
                  <strong>
                    {transition.loading
                      ? t('Loading…')
                      : transition.direction === 'in' ? t('Crossfade in') : t('Crossfade out')}
                  </strong>
                  <span>
                    {formatTime((transition.progress * transition.durationMs) / 1000)} / {formatTime(transition.durationMs / 1000)}
                  </span>
                  {otherTransitionName && (
                    <span className="slot-clip-transition-other">
                      {transition.direction === 'in' ? t('from {name}', { name: otherTransitionName }) : t('to {name}', { name: otherTransitionName })}
                    </span>
                  )}
                </div>
              </div>
            )}
            <button
              type="button"
              className={`slot-clip-handle slot-clip-handle-in${draggingEdge === 'in' ? ' dragging' : ''}`}
              style={{ left: `${trimInPercent}%` }}
              onPointerDown={(event) => {
                event.preventDefault();
                setDraggingEdge('in');
                updateTrimFromPointer('in', event.clientX);
              }}
              aria-label={t('Trim in')}
            />
            <button
              type="button"
              className={`slot-clip-handle slot-clip-handle-out${draggingEdge === 'out' ? ' dragging' : ''}`}
              style={{ left: `${trimOutPercent}%` }}
              onPointerDown={(event) => {
                event.preventDefault();
                setDraggingEdge('out');
                updateTrimFromPointer('out', event.clientX);
              }}
              aria-label={t('Trim out')}
            />
          </div>
        </div>
        <div className="slot-clip-timecodes">
          <div className="slot-clip-timecode">
            <span>{t('Current')}</span>
            <strong>{formatTime(playback.currentTime)}</strong>
          </div>
          <div className="slot-clip-timecode">
            <span>{t('In')}</span>
            <strong>{formatTime(settings.trimIn)}</strong>
          </div>
          <div className="slot-clip-timecode">
            <span>{t('Out')}</span>
            <strong>{formatTime(settings.trimOut)}</strong>
          </div>
          <div className="slot-clip-timecode">
            <span>{t('Length')}</span>
            <strong>{formatTime(settings.trimOut - settings.trimIn)}</strong>
          </div>
        </div>
      </div>

      <div className="properties-section">
        <h4>{t('End')}</h4>
        <div className="slot-clip-end-behavior">
          {(['loop', 'hold', 'clear'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`slot-clip-end-btn${settings.endBehavior === mode ? ' active' : ''}`}
              onClick={() => updateSlotClipSettings(composition.id, duration, { endBehavior: mode })}
            >
              {mode === 'loop' ? t('Loop') : mode === 'hold' ? t('Hold Last Frame') : t('Clear')}
            </button>
          ))}
        </div>
      </div>

      <ResolveInspectorSection title={t('Transition')}>
        <ResolveInspectorNumberRow
          label={t('Crossfade')}
          title={t('Fade time when this slot replaces another slot on its layer. 0 = cut.')}
          suffix=" s"
          decimals={2}
          value={resolveSlotTransitionSeconds(settings)}
          defaultValue={DEFAULT_SLOT_TRANSITION_SECONDS}
          min={0}
          max={4}
          numberMax={MAX_SLOT_TRANSITION_SECONDS}
          hardMin={0}
          hardMax={MAX_SLOT_TRANSITION_SECONDS}
          step={0.05}
          onChange={(transitionTime) => updateSlotClipSettings(composition.id, duration, { transitionTime })}
        />
        <div className="slot-clip-hint">
          {resolveSlotTransitionSeconds(settings) === 0 ? t('Cut') : t('Crossfade from the slot playing on this layer')}
        </div>
      </ResolveInspectorSection>

      <SlotClipKnobs composition={composition} />
    </div>
  );
}
