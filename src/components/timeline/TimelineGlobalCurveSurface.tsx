import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { buildMotionPropertyTargetModel } from '../../services/motionDesign/propertyTargets';
import {
  propertyRegistry,
  resolveClipPropertyAuthoringContext,
  resolveTransformPositionUnitMode,
} from '../../services/properties';
import {
  MOTION_PROPERTY_FAVORITES_CHANGED_EVENT,
  readStoredMotionPropertyFavoritePaths,
} from '../../stores/timeline/viewPreferences';
import type { Keyframe } from '../../types/keyframes';
import type { TimelineClip } from '../../types/timeline';
import type { TimelineClipDragPreview } from '../../stores/timeline/types';
import { applyClipDragPreview } from '../../stores/timeline/clipDragPreview';
import type { PropertyAuthoringCompositionLike } from '../../services/properties/propertyAuthoring';
import { GlobalCurveEditor } from './GlobalCurveEditor';
import type { TimelineGraphTarget } from './hooks/useTimelineGraphController';
import type { TimelineTrackProps } from './types';
import type { ClipTrimState } from './types';
import { applyTimelineGraphTrimPreview } from './utils/timelineGraphTrimPreview';
import {
  buildCurveGraphModel,
  getCurveSeriesId,
  type CurveGraphModel,
  type CurveGraphSeries,
} from './utils/curveGraphModel';
import { t } from '../../i18n';

export type { TimelineGraphTarget } from './hooks/useTimelineGraphController';

const MIN_CURVE_VERTICAL_ZOOM = 0.25;
const MAX_CURVE_VERTICAL_ZOOM = 8;
const CURVE_VERTICAL_ZOOM_STEP = 1.15;

interface CurveSeriesTimeBounds {
  startTime: number;
  endTime: number;
}

interface TimelineGlobalCurveSurfaceProps {
  activeComposition: PropertyAuthoringCompositionLike | null;
  applyTimelineEditOperation: NonNullable<TimelineTrackProps['applyTimelineEditOperation']>;
  clipKeyframes: ReadonlyMap<string, readonly Keyframe[]>;
  clipDragPreview?: TimelineClipDragPreview | null;
  clipTrim?: ClipTrimState | null;
  clips: readonly TimelineClip[];
  height: number;
  onActiveSeriesChange?: (target: TimelineGraphTarget) => void;
  onClose?: () => void;
  onFitSeries?: (timeBounds: CurveSeriesTimeBounds) => void;
  onGraphWheel?: (event: ReactWheelEvent<HTMLDivElement>) => void;
  onSelectKeyframe: TimelineTrackProps['onSelectKeyframe'];
  pixelToTime: (pixel: number) => number;
  preferredTarget?: TimelineGraphTarget | null;
  primaryClipId?: string | null;
  scrollX: number;
  selectedClipIds: ReadonlySet<string>;
  selectedKeyframeIds: ReadonlySet<string>;
  timeToPixel: (time: number) => number;
  trackHeaderWidth: number;
  width: number;
}

function useMotionPropertyFavorites(): string[] {
  const [favoritePaths, setFavoritePaths] = useState(
    () => readStoredMotionPropertyFavoritePaths([]),
  );

  useEffect(() => {
    const refresh = () => setFavoritePaths(readStoredMotionPropertyFavoritePaths([]));
    window.addEventListener('storage', refresh);
    window.addEventListener(MOTION_PROPERTY_FAVORITES_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(MOTION_PROPERTY_FAVORITES_CHANGED_EVENT, refresh);
    };
  }, []);

  return favoritePaths;
}

function buildVisibleCurveModel(
  model: CurveGraphModel,
  mutedSeriesIds: ReadonlySet<string>,
  activeSeriesId: string | null,
): CurveGraphModel {
  const series = model.series.filter((candidate) => !mutedSeriesIds.has(candidate.id));
  const visibleKeyframeIds = new Set(
    series.flatMap((candidate) => candidate.keyframes.map((keyframe) => keyframe.id)),
  );
  return {
    ...model,
    series,
    activeSeriesId,
    selectedKeyframeIds: new Set(
      [...model.selectedKeyframeIds].filter((keyframeId) => visibleKeyframeIds.has(keyframeId)),
    ),
    renderedKeyframes: series.reduce(
      (total, candidate) => total + candidate.keyframes.length,
      0,
    ),
  };
}

export function scaleCurveGraphModelRanges(
  model: CurveGraphModel,
  verticalZoom: number,
): CurveGraphModel {
  const normalizedZoom = Math.max(
    MIN_CURVE_VERTICAL_ZOOM,
    Math.min(MAX_CURVE_VERTICAL_ZOOM, verticalZoom),
  );
  if (Math.abs(normalizedZoom - 1) < 0.000001) return model;

  return {
    ...model,
    series: model.series.map(series => {
      const center = (series.range.min + series.range.max) / 2;
      const halfSpan = Math.max(0.000001, (series.range.max - series.range.min) / 2)
        / normalizedZoom;
      return {
        ...series,
        range: { min: center - halfSpan, max: center + halfSpan },
      };
    }),
  };
}

export function TimelineGlobalCurveSurface({
  activeComposition,
  applyTimelineEditOperation,
  clipKeyframes,
  clipDragPreview,
  clipTrim,
  clips,
  height,
  onActiveSeriesChange,
  onClose,
  onFitSeries,
  onGraphWheel,
  onSelectKeyframe,
  pixelToTime,
  preferredTarget,
  primaryClipId,
  scrollX,
  selectedClipIds,
  selectedKeyframeIds,
  timeToPixel,
  trackHeaderWidth,
  width,
}: TimelineGlobalCurveSurfaceProps) {
  const favoritePaths = useMotionPropertyFavorites();
  const sidebarRef = useRef<HTMLElement>(null);
  const [mutedSeriesIds, setMutedSeriesIds] = useState<Set<string>>(() => new Set());
  const [verticalZoom, setVerticalZoom] = useState(1);
  const trimPreview = useMemo(() => applyTimelineGraphTrimPreview({
    clips,
    clipKeyframes,
    clipTrim,
    selectedClipIds,
  }), [clipKeyframes, clipTrim, clips, selectedClipIds]);
  const previewClips = useMemo(
    () => applyClipDragPreview([...trimPreview.clips], clipDragPreview),
    [clipDragPreview, trimPreview.clips],
  );
  const previewClipKeyframes = trimPreview.clipKeyframes;

  const selectedClips = useMemo(() => {
    const ordered = previewClips.filter((clip) => selectedClipIds.has(clip.id));
    if (!primaryClipId) return ordered;
    const primaryIndex = ordered.findIndex((clip) => clip.id === primaryClipId);
    if (primaryIndex <= 0) return ordered;
    return [ordered[primaryIndex], ...ordered.slice(0, primaryIndex), ...ordered.slice(primaryIndex + 1)];
  }, [previewClips, primaryClipId, selectedClipIds]);

  const allSelectedClipKeyframes = useMemo(
    () => selectedClips.flatMap((clip) => [...(previewClipKeyframes.get(clip.id) ?? [])]),
    [previewClipKeyframes, selectedClips],
  );
  const selectedTargets = useMemo(() => {
    const targets: Array<{ clipId: string; path: string }> = [];
    const seen = new Set<string>();
    const addTarget = (target: TimelineGraphTarget) => {
      const id = getCurveSeriesId(target.clipId, target.property);
      if (seen.has(id)) return;
      seen.add(id);
      targets.push({ clipId: target.clipId, path: target.property });
    };

    allSelectedClipKeyframes
      .filter((keyframe) => selectedKeyframeIds.has(keyframe.id))
      .forEach((keyframe) => addTarget({
        clipId: keyframe.clipId,
        property: keyframe.property,
      }));
    return targets;
  }, [allSelectedClipKeyframes, selectedKeyframeIds]);
  const animatedByClip = useMemo(() => new Map(
    selectedClips.map((clip) => [clip.id, previewClipKeyframes.get(clip.id) ?? []] as const),
  ), [previewClipKeyframes, selectedClips]);
  const propertyTargets = useMemo(() => buildMotionPropertyTargetModel({
    registry: propertyRegistry,
    clips: selectedClips,
    selectedTargets,
    favoritePaths,
    animatedByClip,
  }), [animatedByClip, favoritePaths, selectedClips, selectedTargets]);

  const authoringContextByClipId = useMemo(() => {
    const contexts = new Map();
    if (!activeComposition) return contexts;
    const liveClipIds = clips.map((clip) => clip.id);
    for (const clip of selectedClips) {
      const resolution = resolveClipPropertyAuthoringContext({
        clipId: clip.id,
        compositions: [activeComposition],
        activeCompositionId: activeComposition.id,
        liveClipIds,
        positionUnitMode: resolveTransformPositionUnitMode(clip),
      });
      if (resolution.ok) contexts.set(clip.id, resolution.context);
    }
    return contexts;
  }, [activeComposition, clips, selectedClips]);

  const preferredSeriesId = preferredTarget
    ? getCurveSeriesId(preferredTarget.clipId, preferredTarget.property)
    : null;
  const model = useMemo(() => buildCurveGraphModel({
    propertyTargets: propertyTargets.targets,
    clips: selectedClips,
    clipKeyframes: previewClipKeyframes,
    selectedKeyframeIds,
    activeSeriesId: preferredSeriesId,
    authoringContextByClipId,
  }), [
    authoringContextByClipId,
    previewClipKeyframes,
    preferredSeriesId,
    propertyTargets.targets,
    selectedClips,
    selectedKeyframeIds,
  ]);
  const scaledModel = useMemo(
    () => scaleCurveGraphModelRanges(model, verticalZoom),
    [model, verticalZoom],
  );

  const visibleSeries = model.series.filter((series) => !mutedSeriesIds.has(series.id));
  const effectiveActiveSeriesId = [preferredSeriesId, model.activeSeriesId]
    .find((seriesId) => seriesId && visibleSeries.some((series) => series.id === seriesId))
    ?? visibleSeries[0]?.id
    ?? null;
  const visibleModel = useMemo(
    () => buildVisibleCurveModel(scaledModel, mutedSeriesIds, effectiveActiveSeriesId),
    [effectiveActiveSeriesId, mutedSeriesIds, scaledModel],
  );

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return undefined;

    const handleWheel = (event: WheelEvent) => {
      if (!event.shiftKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const multiplier = event.deltaY < 0
        ? CURVE_VERTICAL_ZOOM_STEP
        : 1 / CURVE_VERTICAL_ZOOM_STEP;
      setVerticalZoom(current => Math.max(
        MIN_CURVE_VERTICAL_ZOOM,
        Math.min(MAX_CURVE_VERTICAL_ZOOM, current * multiplier),
      ));
    };

    sidebar.addEventListener('wheel', handleWheel, { capture: true, passive: false });
    return () => sidebar.removeEventListener('wheel', handleWheel, true);
  }, []);

  const notifyActiveSeries = useCallback((series: CurveGraphSeries) => {
    onActiveSeriesChange?.({ clipId: series.clipId, property: series.property });
  }, [onActiveSeriesChange]);
  const activateSeries = useCallback((seriesId: string) => {
    const series = model.series.find((candidate) => candidate.id === seriesId);
    if (!series) return;
    if (mutedSeriesIds.has(series.id)) {
      setMutedSeriesIds((current) => {
        const next = new Set(current);
        next.delete(series.id);
        return next;
      });
    }
    notifyActiveSeries(series);
  }, [model.series, mutedSeriesIds, notifyActiveSeries]);
  const fitSeries = useCallback((series: CurveGraphSeries) => {
    activateSeries(series.id);
    setVerticalZoom(1);
    if (!onFitSeries) return;

    const firstKeyframe = series.keyframes[0];
    const lastKeyframe = series.keyframes[series.keyframes.length - 1];
    const hasTimeSpan = firstKeyframe && lastKeyframe
      && lastKeyframe.compositionTime > firstKeyframe.compositionTime;
    onFitSeries(hasTimeSpan
      ? {
          startTime: firstKeyframe.compositionTime,
          endTime: lastKeyframe.compositionTime,
        }
      : {
          startTime: series.clipStartTime,
          endTime: series.clipStartTime + series.clipDuration,
        });
  }, [activateSeries, onFitSeries]);

  const toggleSeriesVisibility = useCallback((series: CurveGraphSeries) => {
    const willMute = !mutedSeriesIds.has(series.id);
    if (willMute && effectiveActiveSeriesId === series.id) {
      const nextActive = model.series.find(
        (candidate) => candidate.id !== series.id && !mutedSeriesIds.has(candidate.id),
      );
      if (nextActive) notifyActiveSeries(nextActive);
    }
    setMutedSeriesIds((current) => {
      const next = new Set(current);
      if (next.has(series.id)) next.delete(series.id);
      else next.add(series.id);
      return next;
    });
  }, [effectiveActiveSeriesId, model.series, mutedSeriesIds, notifyActiveSeries]);

  const showOnlyActiveSeries = useCallback(() => {
    if (!effectiveActiveSeriesId) return;
    setMutedSeriesIds(new Set(
      model.series
        .filter((series) => series.id !== effectiveActiveSeriesId)
        .map((series) => series.id),
    ));
  }, [effectiveActiveSeriesId, model.series]);

  const handleGraphWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (!target.closest('.timeline-global-curve-editor-pane')) return;

    if ((event.altKey || event.shiftKey) && onGraphWheel) {
      onGraphWheel(event);
    }
  }, [onGraphWheel]);

  const graphWidth = Math.max(1, width);
  const graphHeight = Math.max(180, height);

  return (
    <div
      className="timeline-global-curve-surface"
      style={{ gridTemplateColumns: `${trackHeaderWidth}px minmax(0, 1fr)` }}
      data-testid="timeline-global-curve-surface"
      onWheelCapture={handleGraphWheel}
    >
      <aside
        ref={sidebarRef}
        className="timeline-global-curve-sidebar"
        aria-label={t('Graph parameters')}
        data-vertical-zoom={verticalZoom.toFixed(3)}
        title={t('Shift+wheel to scale curve height')}
      >
        <div className="timeline-global-curve-sidebar-header">
          <div>
            <strong>{t('Graph')}</strong>
            <span>{visibleSeries.length}/{model.series.length} · {verticalZoom.toFixed(2)}×</span>
          </div>
          <div className="timeline-global-curve-sidebar-actions">
            <button
              type="button"
              onClick={() => setMutedSeriesIds(new Set())}
              disabled={mutedSeriesIds.size === 0}
              title={t('Show all curves')}
              aria-label={t('Show all curves')}
            >
              {t('All')}
            </button>
            <button
              type="button"
              onClick={showOnlyActiveSeries}
              disabled={!effectiveActiveSeriesId || visibleSeries.length <= 1}
              title={t('Show only the active curve')}
              aria-label={t('Show only the active curve')}
            >
              {t('Solo')}
            </button>
            {onClose && (
              <button type="button" onClick={onClose} title={t('Close Graph')} aria-label={t('Close Graph')}>
                ×
              </button>
            )}
          </div>
        </div>
        <div className="timeline-global-curve-series-list" role="tablist" aria-label={t('Curve series')}>
          {model.series.map((series) => {
            const isMuted = mutedSeriesIds.has(series.id);
            const isActive = series.id === effectiveActiveSeriesId;
            return (
              <div
                key={series.id}
                className={`timeline-global-curve-series-row${isActive ? ' active' : ''}${isMuted ? ' muted' : ''}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="timeline-global-curve-series-main"
                  onClick={() => activateSeries(series.id)}
                  onDoubleClick={() => fitSeries(series)}
                  title={`${series.clipName} · ${series.property}`}
                >
                  <span
                    className="timeline-global-curve-series-swatch"
                    style={{ backgroundColor: isActive ? series.color : 'var(--text-muted)' }}
                  />
                  <span className="timeline-global-curve-series-copy">
                    <strong>{t(series.label)}</strong>
                    <span>{series.clipName}{series.unit ? ` · ${series.unit}` : ''}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="timeline-global-curve-visibility"
                  aria-label={isMuted ? t('Show {name} curve', { name: t(series.label) }) : t('Hide {name} curve', { name: t(series.label) })}
                  aria-pressed={!isMuted}
                  title={isMuted ? t('Show {name} curve', { name: t(series.label) }) : t('Hide {name} curve', { name: t(series.label) })}
                  onClick={() => toggleSeriesVisibility(series)}
                >
                  <span aria-hidden="true">{isMuted ? '○' : '●'}</span>
                </button>
              </div>
            );
          })}
          {model.series.length === 0 && (
            <div className="timeline-global-curve-sidebar-empty">{t('No animated parameters.')}</div>
          )}
        </div>
      </aside>
      <div
        className="timeline-global-curve-editor-pane"
        title={t('Alt+wheel to zoom time · Shift+wheel to scroll horizontally')}
      >
        <GlobalCurveEditor
          model={visibleModel}
          width={graphWidth}
          height={graphHeight}
          timeToPixel={(compositionTime) => timeToPixel(compositionTime) - scrollX}
          pixelToTime={(pixel) => pixelToTime(pixel + scrollX)}
          selectedKeyframeIds={selectedKeyframeIds}
          activeSeriesId={effectiveActiveSeriesId}
          onActiveSeriesChange={activateSeries}
          onSelectKeyframe={onSelectKeyframe}
          applyTimelineEditOperation={applyTimelineEditOperation}
          showLegend={false}
          emptyMessage={model.series.length > 0
            ? t('All curves are hidden.')
            : t('No numeric animated properties to graph.')}
        />
      </div>
    </div>
  );
}
