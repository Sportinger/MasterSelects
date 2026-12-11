// Detailed stats overlay component — extracted from Preview.tsx

import { useId, useMemo, useState, type MouseEvent } from 'react';
import type { EngineStats } from '../../types';
import { useEngineStore } from '../../stores/engineStore';
import { useMediaStore } from '../../stores/mediaStore';
import { plural, t } from '../../i18n';

interface StatsOverlayProps {
  stats: EngineStats;
  resolution: { width: number; height: number };
  expanded: boolean;
  onToggle?: () => void;
}

type EffectiveFpsCandidate = {
  label: string;
  value: number;
};

const EFFECTIVE_FPS_WARMUP_MAX_MS = 2_500;
const EFFECTIVE_FPS_MIN_CADENCE_SAMPLES = 3;

function normalizeFps(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.round(value));
}

function getFpsColor(fps: number, targetFps: number): string {
  const target = Math.max(1, targetFps);
  if (fps >= target * 0.9) return '#4f4';
  if (fps >= target * 0.5) return '#ff4';
  return '#f44';
}

function resolveVisualTargetFps(stats: EngineStats, compositionFrameRate: number | undefined): number {
  const renderTargetFps = normalizeFps(stats.targetFps) ?? 60;
  const compFps = normalizeFps(compositionFrameRate);
  return compFps === null
    ? renderTargetFps
    : Math.max(1, Math.min(renderTargetFps, compFps));
}

function isEffectiveFpsWarming(stats: EngineStats): boolean {
  if (stats.isIdle || stats.playbackRunStartedAt === undefined) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - stats.playbackRunStartedAt >= EFFECTIVE_FPS_WARMUP_MAX_MS) return false;

  const playback = stats.playback;
  const cadence = playback?.recentCadence ?? playback;
  return (normalizeFps(stats.fps) ?? 0) === 0
    || Boolean(cadence && cadence.previewFrames > 0
      && cadence.previewFrames < EFFECTIVE_FPS_MIN_CADENCE_SAMPLES)
    || Boolean(cadence && cadence.previewUpdates > 0
      && cadence.previewUpdates < EFFECTIVE_FPS_MIN_CADENCE_SAMPLES)
    || Boolean(cadence && cadence.frameEvents > 0
      && cadence.frameEvents < EFFECTIVE_FPS_MIN_CADENCE_SAMPLES);
}

function getEffectiveFps(stats: EngineStats, visualTargetFps: number, warming: boolean): {
  value: number;
  weakestLink: string;
  candidates: EffectiveFpsCandidate[];
} {
  if (stats.isIdle) {
    return { value: 0, weakestLink: t('Idle'), candidates: [] };
  }

  const candidates: EffectiveFpsCandidate[] = [
    { label: t('Visual target'), value: visualTargetFps },
  ];

  const renderFps = normalizeFps(stats.fps);
  if (renderFps !== null) {
    candidates.push({ label: t('Render'), value: renderFps });
  }

  const playback = stats.playback;
  const cadence = playback?.recentCadence ?? playback;
  const cadenceLabel = playback?.recentCadence ? ' 1s' : '';
  if (cadence && cadence.previewFrames >= (warming ? EFFECTIVE_FPS_MIN_CADENCE_SAMPLES : 1)) {
    const previewRenderFps = normalizeFps(cadence.previewRenderFps);
    const previewUpdateFps = normalizeFps(cadence.previewUpdateFps);
    if (previewRenderFps !== null) {
      candidates.push({ label: `${t('Preview render')}${cadenceLabel}`, value: previewRenderFps });
    }
    if (
      previewUpdateFps !== null
      && cadence.previewUpdates >= (warming ? EFFECTIVE_FPS_MIN_CADENCE_SAMPLES : 1)
    ) {
      candidates.push({ label: `${t('Preview update')}${cadenceLabel}`, value: previewUpdateFps });
    }
  }

  if (cadence && cadence.frameEvents >= (warming ? EFFECTIVE_FPS_MIN_CADENCE_SAMPLES : 1)) {
    const decoderFps = normalizeFps(cadence.cadenceFps);
    if (decoderFps !== null) {
      candidates.push({ label: `${t('Decoder')}${cadenceLabel}`, value: decoderFps });
    }
  }

  const weakest = candidates.reduce((lowest, candidate) => (
    candidate.value < lowest.value ? candidate : lowest
  ));

  return {
    value: weakest.value,
    weakestLink: weakest.label,
    candidates,
  };
}

export function StatsOverlay({ stats, resolution, expanded, onToggle }: StatsOverlayProps) {
  const tooltipId = useId();
  const [tooltipPosition, setTooltipPosition] = useState<{ x: number; y: number } | null>(null);
  const gpuInfo = useEngineStore(s => s.gpuInfo);
  const compositionFrameRate = useMediaStore((s) => {
    const activeCompositionId = s.activeCompositionId;
    return s.compositions.find((composition) => composition.id === activeCompositionId)?.frameRate;
  });
  const splatSequence = stats.renderDispatcher?.splatSequence;
  const splatVisualFps = splatSequence?.visualFrameChangesLastSecond;
  const visualTargetFps = useMemo(
    () => resolveVisualTargetFps(stats, compositionFrameRate),
    [compositionFrameRate, stats],
  );
  const effectiveFpsWarming = isEffectiveFpsWarming(stats);
  const effectiveFps = useMemo(
    () => getEffectiveFps(stats, visualTargetFps, effectiveFpsWarming),
    [effectiveFpsWarming, stats, visualTargetFps],
  );
  const effectiveFpsColor = stats.isIdle || effectiveFpsWarming
    ? '#888'
    : getFpsColor(effectiveFps.value, visualTargetFps);
  const fpsColor = getFpsColor(stats.fps, stats.targetFps);
  const splatFpsColor =
    splatVisualFps === undefined
      ? '#888'
      : splatVisualFps >= 24
        ? '#4f4'
        : splatVisualFps >= 12
          ? '#ff4'
          : '#f44';
  const dropColor = stats.drops.lastSecond > 0 ? '#f44' : '#4f4';
  const decoderColor = stats.decoder === 'NativeHelper'
    ? '#4af'
    : stats.decoder === 'WebCodecs' || stats.decoder === 'WebCodecs+HTMLVideo'
      ? '#4f4'
      : stats.decoder === 'ParallelDecode'
        ? '#a4f'
        : stats.decoder.startsWith('HTMLVideo')
          ? '#fa4'
          : '#888';
  const playbackStatusColor = stats.playback?.status === 'bad' ? '#f44' : stats.playback?.status === 'warn' ? '#ff4' : '#4f4';
  // Determine bottleneck
  const bottleneck = useMemo(() => {
    const { timing } = stats;
    if (timing.total < 10) return null;
    if (timing.importTexture > timing.renderPass && timing.importTexture > timing.submit) {
      return t('Video Import');
    }
    if (timing.renderPass > timing.submit) {
      return t('GPU Render');
    }
    return t('GPU Submit');
  }, [stats]);

  const playbackBottleneck = useMemo(() => {
    const playback = stats.playback;
    if (!playback) return null;
    if (playback.stalePreviewWhileTargetMoved >= 6) return t('Preview freeze');
    if ((playback.collectorDrops ?? 0) > 0) return t('Collector gaps');
    if ((playback.maxPendingSeekMs ?? 0) >= 80) return t('Pending seek');
    if ((playback.decoderResets ?? 0) >= 3) return t('Decoder resets');
    if (playback.queuePressureEvents > 10) return t('Queue pressure');
    return null;
  }, [stats.playback]);

  const formatSceneFrame = (sceneKey: string | undefined): string => {
    if (!sceneKey) return '-';
    const match = sceneKey.match(/_(\d{6})_frame/);
    if (match?.[1]) return match[1];
    return sceneKey.split(/[\\/]/).pop() ?? sceneKey;
  };

  const updateTooltipPosition = (event: MouseEvent<HTMLButtonElement>) => {
    setTooltipPosition({ x: event.clientX - 12, y: event.clientY - 12 });
  };

  if (!expanded) {
    return (
      <button
        type="button"
        className="preview-stats preview-stats-compact"
        onClick={onToggle}
        onMouseEnter={updateTooltipPosition}
        onMouseMove={updateTooltipPosition}
        onMouseLeave={() => setTooltipPosition(null)}
        aria-label={t('Open Stats')}
        aria-describedby={tooltipPosition ? tooltipId : undefined}
      >
        <span
          className={`preview-stats-dot${effectiveFpsColor === '#f44' ? ' preview-stats-dot-critical' : ''}`}
          aria-hidden="true"
        />
        {tooltipPosition && (
          <span
            id={tooltipId}
            role="tooltip"
            className="preview-stats-tooltip"
            style={{ left: tooltipPosition.x, top: tooltipPosition.y }}
          >
            {t('EFF {fps}', { fps: effectiveFps.value })}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="preview-stats preview-stats-expanded">
      <div className="stats-header">
        <span style={{ color: effectiveFpsColor, fontWeight: 'bold', fontSize: 18 }}>{effectiveFps.value}</span>
        <span style={{ opacity: 0.7 }}> {t('effective FPS')}</span>
        {!stats.isIdle && (
          <span style={{ color: fpsColor, marginLeft: 8, fontSize: 12 }}>
            {t('Render {fps} / {target}', { fps: stats.fps, target: stats.targetFps })}
          </span>
        )}
        {splatSequence && (
          <span style={{ color: splatFpsColor, marginLeft: 8, fontSize: 12, fontWeight: 'bold' }}>
            {t('Splat {fps} FPS', { fps: splatVisualFps ?? '' })}
          </span>
        )}
        {stats.isIdle && (
          <span style={{ color: '#888', marginLeft: 8, fontSize: 11 }}>{t('[IDLE]')}</span>
        )}
        <span style={{ opacity: 0.5, marginLeft: 8, fontSize: 11 }}>
          {resolution.width}×{resolution.height}
        </span>
      </div>

      <div className="stats-section">
        <div className="stats-row">
          <span>{t('Effective FPS')}</span>
          <span style={{ color: effectiveFpsColor }}>
            {effectiveFps.value}
          </span>
        </div>
        <div className="stats-row">
          <span>{t('Weakest Link')}</span>
          <span style={{ color: effectiveFpsColor }}>
            {effectiveFps.weakestLink}
          </span>
        </div>
        <div className="stats-row">
          <span>{t('Render FPS')}</span>
          <span style={{ color: fpsColor }}>{stats.fps}</span>
        </div>
        <div className="stats-row">
          <span>{t('Visual Target')}</span>
          <span style={{ color: '#aaa' }}>{visualTargetFps}</span>
        </div>
        {stats.playback && stats.playback.previewFrames > 0 && (
          <div className="stats-row">
            <span>{t('Preview FPS')}</span>
            <span style={{ color: getFpsColor(stats.playback.previewUpdateFps, visualTargetFps) }}>
              {t('update {update} / render {render}', { update: stats.playback.previewUpdateFps, render: stats.playback.previewRenderFps })}
            </span>
          </div>
        )}
        {effectiveFps.candidates.length > 0 && (
          <div className="stats-row" style={{ fontSize: 10, opacity: 0.6 }}>
            <span>{t('FPS Inputs')}</span>
            <span>
              {effectiveFps.candidates.map((candidate) => `${candidate.label} ${candidate.value}`).join(' | ')}
            </span>
          </div>
        )}
        <div className="stats-row">
          <span>{t('Frame Gap')}</span>
          <span style={{ color: stats.timing.rafGap > 20 ? '#ff4' : '#aaa' }}>
            {stats.timing.rafGap.toFixed(1)}ms
          </span>
        </div>
        <div className="stats-row">
          <span>{t('Render Total')}</span>
          <span style={{ color: stats.timing.total > 12 ? '#ff4' : '#aaa' }}>
            {stats.timing.total.toFixed(2)}ms
          </span>
        </div>
      </div>

      <div className="stats-section">
        <div className="stats-label">{t('Pipeline Breakdown')}</div>
        <div className="stats-bar-container">
          <div
            className="stats-bar stats-bar-import"
            style={{ width: `${Math.min(100, (stats.timing.importTexture / 16.67) * 100)}%` }}
            title={t('Import: {ms}ms', { ms: stats.timing.importTexture.toFixed(2) })}
          />
          <div
            className="stats-bar stats-bar-render"
            style={{ width: `${Math.min(100, (stats.timing.renderPass / 16.67) * 100)}%` }}
            title={t('Render: {ms}ms', { ms: stats.timing.renderPass.toFixed(2) })}
          />
          <div
            className="stats-bar stats-bar-submit"
            style={{ width: `${Math.min(100, (stats.timing.submit / 16.67) * 100)}%` }}
            title={t('Submit: {ms}ms', { ms: stats.timing.submit.toFixed(2) })}
          />
        </div>
        <div className="stats-row" style={{ fontSize: 10, opacity: 0.6 }}>
          <span>{t('Import: {ms}ms', { ms: stats.timing.importTexture.toFixed(2) })}</span>
          <span>{t('Render: {ms}ms', { ms: stats.timing.renderPass.toFixed(2) })}</span>
          <span>{t('Submit: {ms}ms', { ms: stats.timing.submit.toFixed(2) })}</span>
        </div>
      </div>

      <div className="stats-section">
        {gpuInfo && (
          <div className="stats-row">
            <span>{t('GPU')}</span>
            <span style={{ color: '#4af' }} title={gpuInfo.description}>{t('WebGPU ({vendor})', { vendor: gpuInfo.vendor })}</span>
          </div>
        )}
        <div className="stats-row">
          <span>{t('Engine')}</span>
          <span style={{ color: stats.isIdle ? '#888' : '#4f4' }}>
            {stats.isIdle ? t('● Idle (saving power)') : t('● Active')}
          </span>
        </div>
        <div className="stats-row">
          <span>{t('Layers')}</span>
          <span>{stats.layerCount}</span>
        </div>
        <div className="stats-row">
          <span>{t('Decoder')}</span>
          <span style={{ color: decoderColor }}>{stats.decoder}</span>
        </div>
        <div className="stats-row">
          <span style={{ color: dropColor }}>{t('Drops (last sec)')}</span>
          <span style={{ color: dropColor }}>{stats.drops.lastSecond}</span>
        </div>
        <div className="stats-row">
          <span>{t('Drops (total)')}</span>
          <span>{stats.drops.count}</span>
        </div>
        {stats.drops.reason !== 'none' && (
          <div className="stats-row">
            <span>{t('Last Drop Reason')}</span>
            <span style={{ color: '#f44' }}>{stats.drops.reason.replace('_', ' ')}</span>
          </div>
        )}
        {bottleneck && (
          <div className="stats-row">
            <span>{t('Bottleneck')}</span>
            <span style={{ color: '#ff4' }}>{bottleneck}</span>
          </div>
        )}
        {playbackBottleneck && (
          <div className="stats-row">
            <span>{t('Playback Bottleneck')}</span>
            <span style={{ color: '#ff4' }}>{playbackBottleneck}</span>
          </div>
        )}
        {splatSequence && (
          <>
            <div className="stats-row">
              <span>{t('Splat Visual FPS')}</span>
              <span style={{ color: splatFpsColor }}>{splatVisualFps}</span>
            </div>
            <div className="stats-row">
              <span>{t('Splat Mode')}</span>
              <span style={{ color: splatSequence.mode === 'target' ? '#4f4' : splatSequence.mode === 'held' ? '#ff4' : '#f44' }}>
                {splatSequence.mode}
              </span>
            </div>
            <div className="stats-row">
              <span>{t('Splat Target/Rendered')}</span>
              <span style={{ color: splatSequence.mode === 'target' ? '#aaa' : '#ff4' }}>
                {formatSceneFrame(splatSequence.targetSceneKey)} / {formatSceneFrame(splatSequence.renderedSceneKey)}
              </span>
            </div>
            <div className="stats-row">
              <span>{t('Splat Background Loads')}</span>
              <span>{splatSequence.backgroundLoads}</span>
            </div>
          </>
        )}
      </div>

      {/* WebCodecs Debug Section (full mode only) */}
      {stats.webCodecsInfo && (
        <div className="stats-section">
          <div className="stats-label">{t('WebCodecs')}</div>
          <div className="stats-row">
            <span>{t('Codec')}</span>
            <span style={{ color: '#4f4' }}>{stats.webCodecsInfo.codec}</span>
          </div>
          <div className="stats-row">
            <span>{t('HW Accel')}</span>
            <span style={{ color: stats.webCodecsInfo.hwAccel === 'prefer-hardware' || stats.webCodecsInfo.hwAccel === 'webgpu-bc' ? '#4f4' : '#fa4' }}>
              {stats.webCodecsInfo.hwAccel}
            </span>
          </div>
          {stats.webCodecsInfo.fallbackReason && (
            <div className="stats-row">
              <span>{t('CPU because')}</span>
              <span style={{ color: '#fa4' }}>{stats.webCodecsInfo.fallbackReason}</span>
            </div>
          )}
          <div className="stats-row">
            <span>{t('Decode Queue')}</span>
            <span style={{ color: stats.webCodecsInfo.decodeQueueSize > 5 ? '#ff4' : '#aaa' }}>
              {stats.webCodecsInfo.decodeQueueSize}
            </span>
          </div>
          <div className="stats-row">
            <span>{t('Samples')}</span>
            <span>{stats.webCodecsInfo.sampleIndex} / {stats.webCodecsInfo.samplesLoaded}</span>
          </div>
        </div>
      )}

      {stats.playback && (
        <div className="stats-section">
          <div className="stats-label">{t('Playback Debug')}</div>
          <div className="stats-row">
            <span>{t('Status')}</span>
            <span style={{ color: playbackStatusColor }}>{stats.playback.status}</span>
          </div>
          <div className="stats-row">
            <span>{t('Pipeline')}</span>
            <span>{stats.playback.pipeline}</span>
          </div>
          {stats.playback.previewFrames > 0 && (
            <div className="stats-row">
              <span>{t('Preview Updates')}</span>
              <span style={{ color: stats.playback.stalePreviewWhileTargetMoved > 0 ? '#ff4' : '#aaa' }}>
                {stats.playback.previewUpdates} / {stats.playback.previewFrames}
              </span>
            </div>
          )}
          {stats.playback.previewFrames > 0 && (
            <div className="stats-row">
              <span>{t('Preview Gap')}</span>
              <span style={{ color: stats.playback.maxPreviewUpdateGapMs >= 180 ? '#f44' : stats.playback.avgPreviewUpdateGapMs >= 80 ? '#ff4' : '#aaa' }}>
                {t('avg {avg} / max {max}ms', { avg: stats.playback.avgPreviewUpdateGapMs, max: stats.playback.maxPreviewUpdateGapMs })}
              </span>
            </div>
          )}
          {stats.playback.previewFrames > 0 && (
            <div className="stats-row">
              <span>{t('Preview Drift')}</span>
              <span style={{ color: stats.playback.maxPreviewDriftMs >= 160 ? '#f44' : stats.playback.avgPreviewDriftMs >= 60 ? '#ff4' : '#aaa' }}>
                {t('avg {avg} / max {max}ms', { avg: stats.playback.avgPreviewDriftMs, max: stats.playback.maxPreviewDriftMs })}
              </span>
            </div>
          )}
          {stats.playback.decoderResets !== undefined && (
            <div className="stats-row">
              <span>{t('Decoder Resets')}</span>
              <span style={{ color: (stats.playback.decoderResets ?? 0) >= 3 ? '#ff4' : '#aaa' }}>
                {stats.playback.decoderResets}
              </span>
            </div>
          )}
          {stats.playback.maxPendingSeekMs !== undefined && (
            <div className="stats-row">
              <span>{t('Pending Seek')}</span>
              <span style={{ color: (stats.playback.maxPendingSeekMs ?? 0) >= 80 ? '#ff4' : '#aaa' }}>
                {t('avg {avg} / max {max}ms', { avg: stats.playback.avgPendingSeekMs ?? 0, max: stats.playback.maxPendingSeekMs ?? 0 })}
              </span>
            </div>
          )}
          {stats.playback.collectorHolds !== undefined && (
            <div className="stats-row">
              <span>{t('Collector Hold/Drop')}</span>
              <span style={{ color: (stats.playback.collectorDrops ?? 0) > 0 ? '#f44' : '#aaa' }}>
                {stats.playback.collectorHolds ?? 0} / {stats.playback.collectorDrops ?? 0}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Audio Status Section */}
      {stats.audio && (
        <div className="stats-section">
          <div className="stats-label">{t('Audio')}</div>
          <div className="stats-row">
            <span>{t('Status')}</span>
            <span style={{
              color: stats.audio.status === 'sync' ? '#4f4'
                : stats.audio.status === 'drift' ? '#ff4'
                : stats.audio.status === 'error' ? '#f44'
                : '#888'
            }}>
              {stats.audio.status === 'sync' ? t('● Sync')
                : stats.audio.status === 'drift' ? t('◐ Drift')
                : stats.audio.status === 'error' ? t('✕ Error')
                : t('○ Silent')}
            </span>
          </div>
          {stats.audio.playing > 0 && (
            <div className="stats-row">
              <span>{t('Playing')}</span>
              <span>{plural(stats.audio.playing, '{count} track', '{count} tracks')}</span>
            </div>
          )}
          {stats.audio.drift > 0 && (
            <div className="stats-row">
              <span>{t('Drift')}</span>
              <span style={{ color: stats.audio.drift > 100 ? '#f44' : stats.audio.drift > 50 ? '#ff4' : '#aaa' }}>
                {stats.audio.drift}ms
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
