import { useMemo } from 'react';

import { endBatch, startBatch } from '../../../stores/historyStore';
import { useTimelineStore } from '../../../stores/timeline';
import type { BlendMode } from '../../../types';
import { DraggableNumber, KeyframeToggle } from './shared';
import { formatBlendModeName } from './sharedConstants';
import { getMotionAdjustmentDiagnostics } from './motionAdjustmentDiagnostics';
import { getRenderHostDevMode, type RenderHostDevMode } from '../../../services/render/renderHostPort';
import { t } from '../../../i18n';

const ADJUSTMENT_BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'add',
] as const satisfies readonly BlendMode[];

/** Render host modes whose worker presenter draws adjustment layers itself. */
const WORKER_RENDER_MODES: ReadonlySet<RenderHostDevMode> = new Set<RenderHostDevMode>(['worker-presenting', 'worker-only', 'worker-gpu-only']);

interface MotionAdjustmentTabProps {
  clipId: string;
  opacity: number;
  blendMode: BlendMode;
}

export function MotionAdjustmentTab({
  clipId,
  opacity,
  blendMode,
}: MotionAdjustmentTabProps) {
  const clip = useTimelineStore((state) => state.clips.find((candidate) => candidate.id === clipId));
  const diagnostics = useMemo(
    () => getMotionAdjustmentDiagnostics(clipId, clip?.effects ?? [], blendMode,
      { workerRenderMode: WORKER_RENDER_MODES.has(getRenderHostDevMode() ?? 'main'), clip }),
    [blendMode, clip, clipId],
  );
  const setPropertyValue = useTimelineStore((state) => state.setPropertyValue);
  const updateClipTransform = useTimelineStore((state) => state.updateClipTransform);

  if (!clip || clip.source?.type !== 'motion-adjustment') {
    return null;
  }

  const opacityPercent = Math.max(0, Math.min(100, opacity * 100));

  return (
    <div
      className="properties-tab-content transform-tab-compact"
      data-guided-properties-tab="adjustment"
      data-guided-target="properties-tab:adjustment"
    >
      <div className="properties-section">
        <div className="control-row transform-option-row">
          <label className="prop-label" htmlFor={`adjustment-blend-${clipId}`}>{t('Blend')}</label>
          <select
            id={`adjustment-blend-${clipId}`}
            value={blendMode}
            onChange={(event) => updateClipTransform(clipId, {
              blendMode: event.target.value as (typeof ADJUSTMENT_BLEND_MODES)[number],
            })}
          >
            {ADJUSTMENT_BLEND_MODES.map((mode) => (
              <option key={mode} value={mode}>{formatBlendModeName(mode)}</option>
            ))}
          </select>
        </div>

        <div className="control-row transform-param-row">
          <KeyframeToggle clipId={clipId} property="opacity" value={opacity} />
          <label className="prop-label">{t('Opacity')}</label>
          <DraggableNumber
            value={opacityPercent}
            onChange={(value) => setPropertyValue(
              clipId,
              'opacity',
              Math.max(0, Math.min(100, value)) / 100,
            )}
            defaultValue={100}
            decimals={1}
            suffix="%"
            min={0}
            max={100}
            sensitivity={1}
            onDragStart={() => startBatch('Adjust adjustment opacity')}
            onDragEnd={() => endBatch()}
          />
        </div>
      </div>

      <div className="properties-section">
        <div className="section-header">{t('Adjustment 1.0')}</div>
        <div
          className={`analysis-status ${diagnostics.compatible && !diagnostics.bypassed && !diagnostics.skipped ? 'ready' : 'error'}`}
          role="status"
          data-testid="motion-adjustment-diagnostics"
        >
          <strong>{!diagnostics.compatible ? t('Render blocked') : diagnostics.bypassed ? t('Effects bypassed')
            : diagnostics.skipped ? t('Properties skipped') : t('Render compatible')}</strong>
          <span>{diagnostics.message}</span>
        </div>
        <p className="property-hint">
          {t('Every video effect, effect graph and the colour correction (Color tab) process the composite below, except the few effects that need a source clip of their own; their cards say why and they are bypassed. A transform, 3D, a crop rectangle or a transition cannot apply to an adjustment layer: each is skipped and named here, in preview and export alike.')}
        </p>
      </div>
    </div>
  );
}
