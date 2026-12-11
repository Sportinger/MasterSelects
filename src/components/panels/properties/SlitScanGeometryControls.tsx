import { useMemo, useSyncExternalStore } from 'react';
import type { EffectControlProps } from '../../../effects/types';
import { slitScanGeometryParams } from '../../../effects/time/slit-scan/geometryParameters';
import { createSlitScanReference } from '../../../effects/time/slit-scan/geometryReference';
import { useInspectorEffectGraph } from '../nodes/workspace/useInspectorEffectGraph';
import { findClipOperatorEffect } from '../../../services/operators/clipOperatorGraphOwner';
import type { EffectOperatorGraph } from '../../../types/operatorGraph';
import { useTimelineStore } from '../../../stores/timeline';
import { useEngineStore } from '../../../stores/engineStore';
import { getTemporalStatus, subscribeTemporalStatus } from '../../../effects/time/temporalResourcePreparation';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { KeyframeToggle } from './shared';
import type { AnimatableProperty } from '../../../types/animationProperties';
import { SlitScanSpaceTimeControls } from './SlitScanSpaceTimeControls';
import { t } from '../../../i18n';
import { translatedOptions } from './translatedOptions';

function isGeometryStatusBusy(message: string): boolean {
  const pairs = /analysed\s+(\d+)\/(\d+)/i.exec(message);
  if (pairs) return Number(pairs[1]) < Number(pairs[2]);
  return /preparing|loading|analysing|computing|rendering|decoding|waiting/i.test(message);
}

export function SlitScanGeometryControls({ params, onChange, clipId, effectInstanceId, operatorGraph }: Pick<EffectControlProps, 'params' | 'onChange' | 'clipId' | 'effectInstanceId'> & { operatorGraph?: EffectOperatorGraph }) {
  // Sampler identities belong to the authored graph, not the interpolated
  // parameter snapshot recreated by the inspector on every playhead update.
  const authoredParams = useTimelineStore(state => findClipOperatorEffect(
    state.clips.find(clip => clip.id === clipId), effectInstanceId ?? '', state.clips,
  )?.params);
  const graphParams = authoredParams ?? params;
  const prepared = useInspectorEffectGraph({ type: 'slit-scan', params: graphParams, operatorGraph });
  const samplerState = useMemo(() => ({ samplers: prepared.graph?.nodes
    .filter(node => node.operator === 'image.sample-history').map(node => node.id) ?? [], error: prepared.error }), [prepared]);
  const { samplers } = samplerState;
  const status = useSyncExternalStore(subscribeTemporalStatus, () => getTemporalStatus(`${effectInstanceId}:geometry`) || getTemporalStatus(effectInstanceId ?? ''));
  const motionStatus = useSyncExternalStore(subscribeTemporalStatus, () => getTemporalStatus(`${effectInstanceId}:dis`));
  const mode = String(params.geometryMode ?? '2d');
  const changeMode = (value: string) => {
        const was3D = clipId && useTimelineStore.getState().clips.find(item => item.id === clipId)?.is3D;
        const promoted = value !== '2d' && !was3D;
        if (clipId && (promoted || (value === '2d' && was3D))) {
          useTimelineStore.getState().toggle3D(clipId);
        }
        const sampler = String(params.geometrySampler ?? (samplers.length === 1 ? samplers[0] : samplers.includes('history') && !operatorGraph ? 'history' : ''));
        onChange({ ...params, geometryMode: value, geometrySampler: sampler, geometryVersion: 1,
          geometryLastMode: value === '2d' ? mode : value,
          geometryPromoted3D: value === '2d' ? false : promoted || params.geometryPromoted3D === true,
          geometryReference: params.geometryReference ?? JSON.stringify(createSlitScanReference('perspective')) });
      };
  return <ResolveInspectorSection title={t('3D geometry')} defaultOpen={mode !== '2d'} enabled={mode !== '2d'}
    onEnabledChange={enabled => changeMode(enabled
      ? ['motion-band', 'motion-surface', 'space-time'].includes(String(params.geometryLastMode)) ? String(params.geometryLastMode) : 'time-surface' : '2d')}>
    <ResolveInspectorRow label={t('Representation')}><InspectorSelect ariaLabel={t('Slit Scan representation')} value={mode}
      options={translatedOptions(slitScanGeometryParams.geometryMode.options)} onChange={changeMode} /></ResolveInspectorRow>
    {mode !== '2d' && <>
      {mode === 'space-time' ? <SlitScanSpaceTimeControls params={params} onChange={onChange} clipId={clipId} effectInstanceId={effectInstanceId} /> : <>
      {!prepared.graph && !prepared.error && <p role="status" className="tracking-panel-status">{t('Preparing graph controls…')}</p>}
      {samplerState.error && <p role="status" className="tracking-panel-status">{samplerState.error}</p>}
      <ResolveInspectorRow label={t('Base time sampler')}><InspectorSelect ariaLabel={t('Slit Scan base time sampler')}
        value={String(params.geometrySampler ?? '')} options={[{ value: '', label: t('Select sampler…') }, ...samplers.map(value => ({ value, label: value }))]}
        onChange={value => onChange({ ...params, geometrySampler: value })} /></ResolveInspectorRow>
      {Object.entries(slitScanGeometryParams).filter(([key]) => key !== 'geometryMode'
        && (!['geometryMotionAmount', 'geometryMotionGaps'].includes(key) || mode === 'motion-surface')).map(([key, parameter]) => parameter.type === 'select'
        ? <ResolveInspectorRow key={key} label={t(parameter.label)}><InspectorSelect ariaLabel={t('Slit Scan {name}', { name: t(parameter.label) })}
          value={String(params[key] ?? parameter.default)} options={translatedOptions(parameter.options)}
          onChange={value => onChange({ ...params, [key]: value, ...(key === 'geometryProjection'
            ? { geometryReference: JSON.stringify(createSlitScanReference(value === 'orthographic' ? 'orthographic' : 'perspective')) } : {}) })} /></ResolveInspectorRow>
        : <ResolveInspectorNumberRow key={key} label={t(parameter.label)} value={Number(params[key] ?? parameter.default)}
          defaultValue={Number(parameter.default)} min={parameter.min!} max={parameter.max!} step={parameter.step!}
          keyframeToggle={parameter.animatable && clipId && effectInstanceId ? <KeyframeToggle clipId={clipId}
            property={`effect.${effectInstanceId}.${key}` as AnimatableProperty} value={Number(params[key] ?? parameter.default)} /> : undefined}
          onChange={value => clipId && effectInstanceId
            ? useTimelineStore.getState().setPropertyValue(clipId, `effect.${effectInstanceId}.${key}` as AnimatableProperty, value)
            : onChange({ ...params, [key]: value })} />)}
      </>}
      {status && <p className={`tracking-panel-status${isGeometryStatusBusy(status) ? ' slit-scan-geometry-status--active' : ''}`} role="status">{t(status)}</p>}
      {motionStatus && (mode === 'motion-surface' || mode === 'motion-band' || Number(params.geometryFlowDepth ?? 0) !== 0)
        && <p className={`tracking-panel-status${isGeometryStatusBusy(motionStatus) ? ' slit-scan-geometry-status--active' : ''}`} role="status">{t(motionStatus)}</p>}
      <ResolveInspectorRow label={t('Reference view')}><ResolveInspectorIconButton ariaLabel={t('Return to Slit Scan reference view')}
        onClick={event => {
          if (event.detail > 0) event.currentTarget.blur();
          const projection = params.geometryProjection === 'orthographic' ? 'orthographic' : 'perspective';
          useEngineStore.getState().setPreviewCameraOverride({ position: { x: 0, y: 0, z: 1 / Math.tan(25 * Math.PI / 180) },
            target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fov: 50, near: .1, far: 1000,
            projection, orthographicScale: 2, applyDefaultDistance: false });
        }}>↶</ResolveInspectorIconButton></ResolveInspectorRow>
    </>}
  </ResolveInspectorSection>;
}
