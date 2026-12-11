import type { EffectControlProps } from '../../../effects/types';
import type { EffectOperatorGraph } from '../../../types/operatorGraph';
import { SlitScanGeometryControls } from './SlitScanGeometryControls';
import { slitScanParams, slitScanNumber } from '../../../effects/time/slit-scan/parameters';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { KeyframeToggle } from './shared';
import { useTimelineStore } from '../../../stores/timeline';
import type { AnimatableProperty } from '../../../types/animationProperties';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { Fragment, useSyncExternalStore } from 'react';
import { getTemporalStatus, subscribeTemporalStatus } from '../../../effects/time/temporalResourcePreparation';
import { useMediaStore } from '../../../stores/mediaStore';
import { SlitScanStabilizationControls } from './SlitScanStabilizationControls';
import { hybridTemporalSampleLimit } from '../../../effects/time/sourceTemporalLimits';
import { SlitScanTimeFieldControls } from './SlitScanTimeFieldControls';
import { ParameterSourceNumberRow } from './ParameterSourceNumberRow';
import { slitScanFullResolutionFactor } from '../../../effects/time/slit-scan/timeFactor';
import { SLIT_SCAN_LOOKS, SLIT_SCAN_LOOK_KEYS, applySlitScanLook, slitScanLookOf } from '../../../effects/time/slit-scan/looks';
import { isParameterNodeDriven } from '../../../services/parameterSources/parameterSourceTargets';
import { finiteEffectNumber } from '../../../effects/_shared/effectNumberParam';
import { stepDecimals, type ParamDisplay } from '../../../effects/paramDisplay';
import { t, msg } from '../../../i18n';
import { translatedOptions } from './translatedOptions';

/** Delay reads like the other seconds of the card's family (Time Stack): "3.00", not "3.000". */
const DELAY_DISPLAY: ParamDisplay = { scale: 1, decimals: 2 };

export function SlitScanControls({ params, onChange, clipId, effectInstanceId, operatorGraph }: EffectControlProps & { operatorGraph?: EffectOperatorGraph }) {
  const motionStatus = useSyncExternalStore(subscribeTemporalStatus, () => getTemporalStatus(`${effectInstanceId}:dis`));
  const seamStatus = useSyncExternalStore(subscribeTemporalStatus, () => getTemporalStatus(`${effectInstanceId}:seams`));
  const setPropertyValue = useTimelineStore(state => state.setPropertyValue);
  const masks = useTimelineStore(state => state.clips.find(clip => clip.id === clipId)?.masks);
  const files = useMediaStore(state => state.files);
  const mediaId = useTimelineStore(state => {
    const clip = state.clips.find(item => item.id === clipId); return clip?.source?.mediaFileId ?? clip?.mediaFileId;
  });
  const media = files.find(file => file.id === mediaId);
  const originalHistory = ['hybrid', 'resident'].includes(String(params.temporalStorage));
  const sampleLimit = originalHistory ? hybridTemporalSampleLimit(media?.width, media?.height) : 256;
  const timeFactorKeyframed = useTimelineStore(state => !!clipId && !!effectInstanceId
    && state.hasKeyframes(clipId, `effect.${effectInstanceId}.timeFactor` as AnimatableProperty));
  const fullResolution = slitScanFullResolutionFactor(media?.fps, slitScanNumber(params, 'delay'),
    Math.min(sampleLimit, slitScanNumber(params, 'temporalSamples')));
  const fullResolutionTitle = timeFactorKeyframed ? t('Match sample resolution is unavailable while Time factor has keyframes')
    : !fullResolution ? t('Match sample resolution needs a video frame rate and a Delay above zero')
    : fullResolution.capped
      ? t('Match sample resolution: Time factor {factor}× gives {frames} source frames for {steps} sample steps (capped at 100×; raise Delay to reach one frame per sample). Bypass slowdown stays as set.', { factor: fullResolution.factor, frames: fullResolution.frames, steps: fullResolution.steps })
      : t('Match sample resolution: Time factor {factor}× gives {frames} source frames for {steps} sample steps. Bypass slowdown stays as set.', { factor: fullResolution.factor, frames: fullResolution.frames, steps: fullResolution.steps });
  const motionCompensationNote = params.temporalStorage !== 'resident'
    ? t('Needs GPU history · resident video volume; this storage samples without motion.')
    : params.temporalMotion !== 'motion' ? t('Off · shifts each frame along DIS optical flow to the exact requested time.')
    : params.temporalBatch === 'block'
      ? t('{status} · export renders individual frames', { status: motionStatus ? t(motionStatus) : t('DIS · waiting for source pairs…') })
      : motionStatus || t('DIS · waiting for source pairs…');
  const selectedMask = masks?.find(mask => mask.id === params.protectionMask);
  // Look values with keyframes or a node source keep animating: a Look cannot set them, so it reads Custom.
  const animatedLookKeys = useTimelineStore(state => {
    const clip = state.clips.find(item => item.id === clipId);
    return clip && effectInstanceId ? SLIT_SCAN_LOOK_KEYS.filter(key => state.hasKeyframes(clip.id, `effect.${effectInstanceId}.${key}` as AnimatableProperty)
      || isParameterNodeDriven(clip, `effect.${effectInstanceId}.${key}`)).join(',') : '';
  });
  const animatedLookLabels = animatedLookKeys ? animatedLookKeys.split(',').map(key => slitScanParams[key].label).join(', ') : '';
  // The graph clamps Delay to 0–60 s (safe-delay); a saved or tool-set value beyond that is said, not hidden.
  const rawDelay = finiteEffectNumber(params.delay, Number(slitScanParams.delay.default));
  const delayOutOfRange = rawDelay < slitScanParams.delay.min! || rawDelay > slitScanParams.delay.max!;
  const changeNumber = (key: string, value: number) => clipId && effectInstanceId
    ? setPropertyValue(clipId, `effect.${effectInstanceId}.${key}` as AnimatableProperty, value)
    : onChange({ ...params, [key]: value });
  const renderGroup = (group: string, section: { enabled?: boolean; onEnabledChange?: (enabled: boolean) => void } = {}) => <ResolveInspectorSection key={group} title={t(group)}
      bypassGroupId={({ 'Time map': 'time-map', 'Subject protection': 'subject-protection', 'Protected center': 'scan-protection' } as Record<string, string>)[group]}
      defaultOpen={group === 'Time'} {...section}>
      {group === 'Time' && delayOutOfRange && <p className="tracking-panel-status" role="status">
        {t('Delay {value} s is outside 0–60 s and is used as {used} s.', { value: rawDelay, used: slitScanNumber(params, 'delay') })}</p>}
      {Object.entries(slitScanParams).filter(([key, parameter]) => parameter.group === group && !['temporalMode', 'temporalResolution'].includes(key)).map(([key, parameter]) => {
        if (key === 'temporalMemory' && params.temporalStorage !== 'resident') return null;
        if (key === 'temporalBatch' && !originalHistory) return null;
        if (key === 'seamEdgeProtection' && !(Number(params.seamSmoothing) > 0)) return null;
        // A control the current Profile does not read is dimmed with the reason, like the shared effect rows.
        const inactive = !!parameter.activeWhen && !parameter.activeWhen.values.includes(String(params[parameter.activeWhen.param] ?? slitScanParams[parameter.activeWhen.param].default));
        const inactiveTitle = inactive ? parameter.activeWhen!.note : undefined;
        const inactiveNote = inactive ? <div className="resolve-effect-row-note">{parameter.activeWhen!.note}</div> : null;
        if (parameter.type === 'select') return <ResolveInspectorRow key={key} label={t(parameter.label)}>
          <InspectorSelect ariaLabel={t('Slit Scan {name}', { name: t(parameter.label) })} value={String(params[key] ?? parameter.default)}
            options={translatedOptions(parameter.options)} onChange={value => onChange({ ...params, [key]: value })} />
        </ResolveInspectorRow>;
        const property = `effect.${effectInstanceId}.${key}` as AnimatableProperty;
        if (key === 'delay' && clipId && effectInstanceId) return <ParameterSourceNumberRow key={key} clipId={clipId} property={property} display={DELAY_DISPLAY} />;
        const maximum = key === 'temporalSamples' ? sampleLimit : parameter.max!;
        return <Fragment key={key}>{key === 'angle' && <ResolveInspectorRow label={t('Scan direction')} disabled={inactive} title={inactiveTitle}>
          <InspectorSelect ariaLabel={t('Slit Scan scan direction')}
            value={[0, 90, -90, 180].includes(slitScanNumber(params, key)) ? String(slitScanNumber(params, key)) : 'custom'}
            options={[{ value: '0', label: t('Left → right') }, { value: '90', label: t('Top → bottom') },
              { value: '-90', label: t('Bottom → top') }, { value: '180', label: t('Right → left') }, { value: 'custom', label: t('Custom angle'), disabled: true }]}
            onChange={value => changeNumber(key, Number(value))} />
        </ResolveInspectorRow>}<ResolveInspectorNumberRow label={t(parameter.label)} value={Math.min(maximum, slitScanNumber(params, key))}
          defaultValue={Number(parameter.default)} min={parameter.min!} max={maximum} step={parameter.step!} decimals={stepDecimals(parameter.step!)} disabled={inactive} title={inactiveTitle}
          actions={key === 'timeFactor' ? <><ResolveInspectorIconButton ariaLabel={t('Match sample resolution')}
            title={fullResolutionTitle} disabled={!fullResolution || timeFactorKeyframed}
            active={!!fullResolution && slitScanNumber(params, 'timeFactor') === fullResolution.factor}
            onClick={event => { if (event.detail > 0) event.currentTarget.blur();
              if (fullResolution) onChange({ ...params, timeFactor: fullResolution.factor }); }}>
            <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M1 3h2v10H1zM5 3h2v10H5zM9 3h2v10H9zM13 3h2v10h-2z" /></svg>
          </ResolveInspectorIconButton><ResolveInspectorIconButton ariaLabel={t('Bypass slowdown')}
            title={t('Bypass slowdown: keep the Time factor acceleration')} active={params.bypassSlowdown === true}
            onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onChange({ ...params, bypassSlowdown: params.bypassSlowdown !== true }); }}>
            <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m2 3 5 5-5 5V3Zm7 0 5 5-5 5V3Z" /></svg>
          </ResolveInspectorIconButton></> : key === 'scanStretchThreshold' ? <ResolveInspectorIconButton
            ariaLabel={t('Show stretch mask')} title={t('Show DIS stretch above the threshold in red (preview only)')}
            active={params.scanSmoothingPreview === true}
            onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onChange({ ...params, scanSmoothingPreview: params.scanSmoothingPreview !== true }); }}>
            <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8Z" /><circle cx="8" cy="8" r="2" /></svg>
          </ResolveInspectorIconButton> : undefined}
          keyframeToggle={parameter.animatable && clipId && effectInstanceId ? <KeyframeToggle clipId={clipId} property={property} value={slitScanNumber(params, key)} /> : undefined}
          hardMin={parameter.min} hardMax={maximum} onChange={value => changeNumber(key, key === 'temporalSamples' ? Math.round(value) : value)} />{inactiveNote}</Fragment>;
      })}
      {group === 'Sampling' && (params.scanSmoothingPreview === true || Number(params.scanSmoothing) > 0) && motionStatus &&
        <ResolveInspectorRow label={t('Motion analysis')}><span role="status" title={motionStatus && t(motionStatus)}>{motionStatus && t(motionStatus)}</span></ResolveInspectorRow>}
      {group === 'Motion compensation' && <ResolveInspectorRow label={t('Status')}>
        <span role="status" title={motionCompensationNote}>{motionCompensationNote}</span></ResolveInspectorRow>}
      {group === 'Sampling' && Number(params.seamSmoothing) > 0 && seamStatus &&
        <ResolveInspectorRow label={t('Seam smoothing')}><span role="status" title={seamStatus && t(seamStatus)}>{seamStatus && t(seamStatus)}</span></ResolveInspectorRow>}
  </ResolveInspectorSection>;
  // The look of the scan first (Time, Wave); storage and sampling technicalities below, collapsed. The wrapper is
  // no container of its own: rows size by the Properties tab like every effect card (ResolveInspectorNarrow.css).
  // Slit Scan's own Preset row: its presets set only the Time and Wave values (looks.ts), so it does not use
  // the shared row, which would return storage, 3D geometry and time fields to their defaults.
  return <div className="effects-tab effect-sections">
    <div className="effect-preset-row">
      <ResolveInspectorRow label={t('Preset')}>
        <InspectorSelect ariaLabel={t('Slit Scan preset')} value={slitScanLookOf(params, animatedLookKeys ? animatedLookKeys.split(',') : [])}
          options={[{ value: 'custom', label: t('Apply preset…'), disabled: true }, ...SLIT_SCAN_LOOKS.map(item => ({ value: item.id, label: item.label }))]}
          onChange={value => onChange(applySlitScanLook(params, value))} />
      </ResolveInspectorRow>
      {animatedLookLabels && <p className="effect-preset-notice" role="status">
        {t('Animated, so a preset leaves it as it is: {names}.', { names: animatedLookLabels })}</p>}
    </div>
    {renderGroup(msg('Time'))}
    {renderGroup(msg('Wave'))}
    {renderGroup(msg('Sampling'))}
    {renderGroup(msg('Motion compensation'), { enabled: params.temporalMotion === 'motion',
      onEnabledChange: enabled => onChange({ ...params, temporalMotion: enabled ? 'motion' : 'off' }) })}
    <ResolveInspectorSection title={t('Preview quality')} defaultOpen={false}>
      <ResolveInspectorRow label={t('Quality')}><InspectorSelect ariaLabel={t('Slit Scan preview quality')}
        value={params.temporalResolution === 'native' ? 'full' : 'preview'}
        options={[{ value: 'preview', label: t('Small preview · 160 px') }, { value: 'full', label: originalHistory ? t('Full size · original') : t('Full size · follows Proxy mode') }]}
        onChange={value => onChange({ ...params, temporalResolution: value === 'full' ? 'native' : '160' })} /></ResolveInspectorRow>
      {params.temporalStorage === 'resident' && params.temporalResolution === 'native' && <ResolveInspectorRow label={t('Preview quality')}>
        <InspectorSelect ariaLabel={t('Slit Scan preview quality')} value={String(params.temporalPreview ?? 'full')}
          options={translatedOptions(slitScanParams.temporalPreview.options)}
          onChange={value => onChange({ ...params, temporalPreview: value })} />
      </ResolveInspectorRow>}
    </ResolveInspectorSection>
    <SlitScanGeometryControls params={params} onChange={onChange} clipId={clipId} effectInstanceId={effectInstanceId} operatorGraph={operatorGraph} />
    <SlitScanStabilizationControls params={params} onChange={onChange} clipId={clipId} effectInstanceId={effectInstanceId} />
    <SlitScanTimeFieldControls params={params} onChange={onChange} clipId={clipId} effectInstanceId={effectInstanceId} />
    <ResolveInspectorSection title={t('Protection mask')} bypassGroupId="subject-protection" defaultOpen={false}>
      <ResolveInspectorRow label={t('Clip mask')}><InspectorSelect ariaLabel={t('Slit Scan protection mask')}
        value={String(params.protectionMask ?? '')} options={[{ value: '', label: t('None') },
          ...(params.protectionMask && !selectedMask ? [{ value: String(params.protectionMask), label: t('Missing mask'), disabled: true }] : []),
          ...(masks ?? []).filter(mask => mask.purpose !== 'crop').map(mask => ({ value: mask.id, label: mask.name }))]}
        onChange={value => onChange({ ...params, protectionMask: value })} /></ResolveInspectorRow>
      {selectedMask && clipId && <ResolveInspectorNumberRow label={t('Mask feather')} value={selectedMask.feather} defaultValue={30}
        min={0} max={200} hardMin={0} hardMax={1000} numberMax={1000} step={1} suffix="px"
        onChange={value => setPropertyValue(clipId, `mask.${selectedMask.id}.feather`, value)} />}
    </ResolveInspectorSection>
    {[msg('Subject protection'), msg('Protected center')].map(group => renderGroup(group))}
  </div>;
}
