import { ColorLabelGroupInfo } from './ColorLabelGroupInfo';
import { EffectStyleRow } from './EffectStyleRow';
import { EffectPresetRow } from './EffectPresetRow';
import { ChromaKeyControls } from './ChromaKeyControls';
import { TimeStackControls } from './TimeStackControls';
import { LensCorrectionControls } from './LensCorrectionControls';
import { GuidedPerspectiveControls } from './GuidedPerspectiveControls';
import { SlitScanControls } from './SlitScanControls';
import { EffectSectionBypass } from './resolveInspector/EffectSectionBypass';
import { ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { SplatExplorationControls } from './SplatExplorationControls';
// Effects Tab - Add and configure visual/audio effects
import { Fragment, Suspense, memo, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { shallow } from 'zustand/shallow';
import { useTimelineStore } from '../../../stores/timeline';
import { useEngineStore } from '../../../stores/engineStore';
import { startBatch, endBatch } from '../../../stores/historyStore';
import {
  createEffectProperty,
  type AnimatableProperty,
} from '../../../types/animationProperties';
import type { AudioEffectParamValue } from '../../../types/audio';
import { isAudioEffect, type EffectType } from '../../../types/effects';
import { EFFECT_REGISTRY, getDefaultParams, getCategoriesWithEffects, getEffectDisplayName, getRenderedDefaultParams } from '../../../effects';
import { groupEffectParameters } from '../../../effects/parameterGroups';
import { foldInactiveParamSections } from './inactiveParamSections';
import { VoxelReliefControls } from './VoxelReliefControls';
import { EXTRA_CONTROLS_REGISTRY } from '../../../effects/extraControlsRegistry';
import '../../../effects/effectParameterGroups.css';
import { addParticleDisintegrateOutroPreset } from '../../../effects/presets/particleDisintegrateOutro';
import {
  EffectKeyframeToggle,
} from './shared';
import { LabeledValue } from './LabeledValue';
import { VolumeTab } from './VolumeTab';
import { ColorGraphEffectEntry } from './ColorGraphEffectEntry';
import { ParameterSourceNumberRow } from './ParameterSourceNumberRow';
import { ExposedGraphValueControls } from './ExposedGraphValueControls';
import { exposedGraphValues } from '../../../services/operators/exposedGraphValues';
import { getParameterSourceTarget } from '../../../services/parameterSources/parameterSourceTargets';
import { resolveLinkedAudioClip } from '../../../services/nodeGraph/clipGraphProjectionAudio';
import { LandmarkTrackingControls } from './LandmarkTrackingControls';
import { EffectCatalogPicker, type EffectCatalogGroup } from './EffectCatalogPicker';
import { effectsDependOnPlayhead } from './effectsPlayheadDependency';
import { MotionAdjustmentEffectNotice, MotionAdjustmentLayerNotice } from './MotionAdjustmentEffectNotice';
import { adjustmentEffectCatalog } from './adjustmentEffectCatalog';
import { trackEditorControlCommitted } from '../../../services/productAnalytics';
import { EffectGpuFailureNotice } from './EffectGpuFailureNotice';
import { EffectBudgetNotice } from './EffectBudgetNotice';
import { ResolveEffectParamRow } from './ResolveEffectParamRow';
import { hasResolveEffectParamRow, usesResolveEffectRows } from './resolveEffectRows';
import { effectParamDefinitions } from '../../../services/operators/effectParamVisibility';
import { EffectParamRangeNotice } from './EffectParamRangeNotice';
import { useMIDILiveClipRevision } from '../../../hooks/useMIDILiveClipRevision';
import './effectValueControls.css';
import { t } from '../../../i18n';
import { effectParamLabel } from './effectParamLabel';

type PrimitiveEffectParamValue = number | boolean | string;
type PrimitiveEffectParams = Record<string, PrimitiveEffectParamValue>;
type EffectParamsRecord = Record<string, AudioEffectParamValue>;

function toPrimitiveEffectParams(
  params: EffectParamsRecord | undefined,
  defaults: PrimitiveEffectParams = {},
): PrimitiveEffectParams {
  const primitiveParams: PrimitiveEffectParams = { ...defaults };
  for (const [key, value] of Object.entries(params ?? {})) {
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
      primitiveParams[key] = value;
    }
  }
  return primitiveParams;
}

// Single parameter control renderer
function renderParamControl(
  paramName: string,
  paramDef: { type: string; label: string; default: PrimitiveEffectParamValue; min?: number; max?: number; step?: number; options?: { value: string; label: string }[]; animatable?: boolean },
  value: PrimitiveEffectParamValue,
  effect: { id: string; params: PrimitiveEffectParams },
  onChange: (params: PrimitiveEffectParams) => void,
  defaults: PrimitiveEffectParams,
  clipId?: string,
  noMaxLimit?: boolean,
  onDragStart?: () => void,
  onDragEnd?: () => void,
  onParamCommit?: (
    paramName: string,
    controlKind: 'checkbox' | 'number' | 'select',
    inputMethod: 'click' | 'drag' | 'keyboard' | 'reset' | 'select' | 'type',
  ) => void,
) {
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const defaultValue = defaults[paramName];
    if (defaultValue !== undefined) onChange({ ...effect.params, [paramName]: defaultValue });
  };

  const renderKfToggle = (val: number) => {
    if (!clipId) return null;
    return <EffectKeyframeToggle clipId={clipId} effectId={effect.id} paramName={paramName} value={val} />;
  };

  switch (paramDef.type) {
    case 'number': {
      const sourceClip = clipId ? useTimelineStore.getState().clips.find(clip => clip.id === clipId) : undefined;
      const property = `effect.${effect.id}.${paramName}`;
      if (sourceClip && getParameterSourceTarget(sourceClip, property)) return <ParameterSourceNumberRow key={paramName} clipId={sourceClip.id} property={property} />;
      const min = paramDef.min ?? 0;
      // For quality params with noMaxLimit, allow much higher values
      const max = noMaxLimit ? (paramDef.max ?? 1) * 10 : (paramDef.max ?? 1);
      const range = max - min;
      const decimals = paramDef.step && paramDef.step >= 1 ? 0 : paramDef.step && paramDef.step >= 0.1 ? 1 : 2;
      const persistenceKey = `effect.${clipId ?? 'global'}.${effect.id}.${paramName}`;
      const midiTarget = clipId ? {
        clipId,
        property: createEffectProperty(effect.id, paramName),
        label: paramDef.label,
        currentValue: value as number,
        min,
        max,
      } : null;
      return (
        <div className="control-row effect-param-row" key={paramName}>
          <LabeledValue
            className="effect-param-value"
            label={effectParamLabel(paramDef)}
            value={value as number}
            onChange={(v) => onChange({ ...effect.params, [paramName]: v })}
            defaultValue={paramDef.default as number}
            sensitivity={Math.max(0.5, range / 100)}
            decimals={decimals}
            min={min}
            max={noMaxLimit ? undefined : max}
            persistenceKey={persistenceKey}
            ariaLabel={effectParamLabel(paramDef)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onCommit={(method) => onParamCommit?.(paramName, 'number', method)}
            keyframeToggle={paramDef.animatable ? renderKfToggle(value as number) : undefined}
            midiTarget={midiTarget}
          />
        </div>
      );
    }

    case 'boolean':
      return (
        <div className="control-row checkbox-row" key={paramName}>
          <label>
            <input
              type="checkbox"
              checked={value as boolean}
              onChange={(e) => {
                onChange({ ...effect.params, [paramName]: e.target.checked });
                onParamCommit?.(paramName, 'checkbox', 'click');
              }}
            />
            {effectParamLabel(paramDef)}
          </label>
        </div>
      );

    case 'select':
      return (
        <div className="control-row" key={paramName}>
          <label>{effectParamLabel(paramDef)}</label>
          <select
            value={value as string}
            onChange={(e) => {
              onChange({ ...effect.params, [paramName]: e.target.value });
              onParamCommit?.(paramName, 'select', 'select');
            }}
          >
            {paramDef.options?.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(opt.label)}</option>
            ))}
          </select>
        </div>
      );

    case 'text':
      return (
        <div className="control-row" key={paramName} onContextMenu={handleContextMenu}>
          <label>{effectParamLabel(paramDef)}</label>
          <input
            type="text"
            value={value as string}
            onFocus={onDragStart}
            onChange={(e) => onChange({ ...effect.params, [paramName]: e.target.value })}
            onBlur={() => {
              onDragEnd?.();
              onParamCommit?.(paramName, 'number', 'type');
            }}
          />
        </div>
      );

    default:
      return null;
  }
}

// Effect parameters with collapsible Quality section
interface EffectParamsProps {
  effect: { id: string; type: string; params: PrimitiveEffectParams; operatorGraph?: import('../../../types/operatorGraph').EffectOperatorGraph };
  onChange: (params: PrimitiveEffectParams) => void;
  clipId?: string;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onParamCommit?: (
    paramName: string,
    controlKind: 'checkbox' | 'number' | 'select',
    inputMethod: 'click' | 'drag' | 'keyboard' | 'reset' | 'select' | 'type',
  ) => void;
}

type EffectParamsViewProps = Omit<EffectParamsProps, 'onChange' | 'onParamCommit'> & { clipId: string };

const EffectParams = memo(function EffectParams(props: EffectParamsViewProps) {
  const { clipId, effect } = props;
  const onChange = (params: PrimitiveEffectParams) => {
    const { setPropertyValue, updateClipEffect } = useTimelineStore.getState();
    const patch: PrimitiveEffectParams = {};
    Object.entries(params).forEach(([paramName, value]) => {
      // Controls may return a full snapshot. Only authored changes should
      // touch the graph, invalidate rendering, or create keyframes.
      if (Object.is(value, effect.params[paramName])) return;
      if (typeof value === 'number') {
        setPropertyValue(clipId, `effect.${effect.id}.${paramName}` as AnimatableProperty, value);
      } else {
        patch[paramName] = value;
      }
    });
    if (Object.keys(patch).length) updateClipEffect(clipId, effect.id, patch);
  };
  const onParamCommit: EffectParamsProps['onParamCommit'] = (paramName, controlKind, inputMethod) => {
    trackEditorControlCommitted({ area: 'effect', controlId: paramName, controlKind, inputMethod,
      interaction: inputMethod === 'reset' ? 'reset' : 'change', itemId: effect.type, itemKind: 'effect' });
  };
  return <EffectSectionBypass clipId={clipId} effectId={effect.id}>
    <ExposedGraphValueControls clipId={clipId} effect={effect} />
    <EffectParamsContent {...props} onChange={onChange} onParamCommit={onParamCommit} />
    <EffectBudgetNotice effectType={effect.type} params={effect.params} operatorGraph={effect.operatorGraph} />
  </EffectSectionBypass>;
}, (previous, next) => previous.clipId === next.clipId
  && previous.effect.id === next.effect.id && previous.effect.type === next.effect.type
  && previous.effect.operatorGraph === next.effect.operatorGraph
  && shallow(previous.effect.params, next.effect.params)
  && previous.onDragStart === next.onDragStart && previous.onDragEnd === next.onDragEnd);

function EffectParamsContent({ effect, onChange, clipId, onDragStart, onDragEnd, onParamCommit }: EffectParamsProps) {
  const [qualityExpanded, setQualityExpanded] = useState(false);

  const effectDef = EFFECT_REGISTRY.get(effect.type);
  if (!effectDef) {
    return <p className="effect-info">{t('Unknown effect type: {type}', { type: effect.type })}</p>;
  }

  const defaults = getDefaultParams(effect.type);

  if (Object.keys(effectDef.params).length === 0) {
    // Parameterless effects with their own inspector (Flocking shows its swarm controls).
    const Controls = EXTRA_CONTROLS_REGISTRY[effectDef.id];
    if (Controls) return <div className="effect-extra-controls"><Suspense fallback={null}><Controls effectInstanceId={effect.id} effectId={effect.type} params={effect.params} onChange={onChange} clipId={clipId} /></Suspense></div>;
    return exposedGraphValues(effect.operatorGraph).length ? null : <p className="effect-info">{t('No parameters')}</p>;
  }

  if (effect.type === 'chroma-key') return <ChromaKeyControls effectId={effect.type} effectInstanceId={effect.id} params={effect.params} operatorGraph={effect.operatorGraph} onChange={onChange} clipId={clipId} />;
  if (effect.type === 'time-stack') return <TimeStackControls effectId={effect.type} effectInstanceId={effect.id} params={effect.params} operatorGraph={effect.operatorGraph} onChange={onChange} clipId={clipId} />;
  if (effect.type === 'lens-correction') return <LensCorrectionControls effectId={effect.type} effectInstanceId={effect.id} params={effect.params} onChange={onChange} clipId={clipId} />;
  if (effect.type === 'guided-perspective') return <GuidedPerspectiveControls effectId={effect.type} effectInstanceId={effect.id} params={effect.params} onChange={onChange} clipId={clipId} />;

  if (effect.type === 'slit-scan') return <SlitScanControls effectId={effect.type} effectInstanceId={effect.id} params={effect.params} operatorGraph={effect.operatorGraph} onChange={onChange} clipId={clipId} />;

  if (effect.type === 'splat-exploration' && clipId) return <SplatExplorationControls clipId={clipId} effectId={effect.id} />;
  if (effect.type === 'voxel-relief' && clipId) return <VoxelReliefControls clipId={clipId} effectId={effect.id} />;

  // Hidden/retired parameters follow what this instance's graph actually reads.
  const parameterGroups = groupEffectParameters(effectParamDefinitions(effect));
  const resolveRows = usesResolveEffectRows(effect.type, effectDef.params);
  const rowsClass = (base: string) => resolveRows ? `${base} effect-params--resolve-rows` : base;
  const row = (paramName: string, paramDef: typeof effectDef.params[string], noMaxLimit = false, noteShown = false) => {
    const value = effect.params[paramName] ?? paramDef.legacyDefault ?? paramDef.default;
    // Decide before creating the element: a rendered-null Resolve row would hide the parameter.
    if (resolveRows && hasResolveEffectParamRow(paramDef)) return <ResolveEffectParamRow key={paramName} paramName={paramName} definition={paramDef} noteShown={noteShown}
      value={value} effect={effect} clipId={clipId} onChange={onChange} onDragStart={onDragStart} onDragEnd={onDragEnd} onParamCommit={onParamCommit} />;
    return renderParamControl(paramName, paramDef, value, effect, onChange, defaults, clipId, noMaxLimit, onDragStart, onDragEnd, onParamCommit);
  };
  const ExtraControls = EXTRA_CONTROLS_REGISTRY[effectDef.id];
  const ungroupedParams = parameterGroups.find((group) => group.id === '__ungrouped__')?.params ?? [];
  // Sections that act only in another mode fold into one closed section with the reason shown once.
  const { active: namedGroups, folded: inactiveSections } = foldInactiveParamSections(
    parameterGroups.filter((group) => !group.quality && group.label), effectDef.params, effect.params);
  const qualityParams = parameterGroups.find((group) => group.quality)?.params ?? [];

  const handleResetQuality = () => {
    const resetParams: PrimitiveEffectParams = { ...effect.params };
    qualityParams.forEach(([name, def]) => {
      resetParams[name] = def.default;
    });
    onDragStart?.();
    try {
      onChange(resetParams);
    } finally {
      onDragEnd?.();
    }
    onParamCommit?.('quality', 'number', 'reset');
  };

  return (
    <>
      {ungroupedParams.length > 0 && (
        <div className={rowsClass('effect-param-section')}>
          {ungroupedParams.map(([paramName, paramDef]) => row(paramName, paramDef))}
        </div>
      )}

      {namedGroups.map((group) => {
        return (
          <ResolveInspectorSection key={group.id} title={group.label!} defaultOpen={group.id !== 'group:camera'}>
              <div className={rowsClass('effect-quality-params')}>
                {group.params.map(([paramName, paramDef]) => row(paramName, paramDef))}
              </div>
          </ResolveInspectorSection>
        );
      })}
      {inactiveSections.map(section => <ResolveInspectorSection key={section.key} title={section.title} defaultOpen={false}>
        <p className="resolve-effect-row-note">{t(section.note)}</p>
        <div className={rowsClass('effect-quality-params')}>{section.params.map(([paramName, paramDef]) => row(paramName, paramDef, false, true))}</div>
      </ResolveInspectorSection>)}

      {/* Quality section (collapsible) */}
      {qualityParams.length > 0 && (
        <div className="effect-quality-section">
          <div className="effect-quality-header" onClick={() => setQualityExpanded(!qualityExpanded)}>
            <span className="effect-quality-toggle">{qualityExpanded ? '\u25BC' : '\u25B6'}</span>
            <span className="effect-quality-title">{t('Quality')}</span>
            {qualityExpanded && (
              <button
                className="btn btn-xs effect-quality-reset"
                onClick={(e) => { e.stopPropagation(); handleResetQuality(); }}
                title={t('Reset quality to defaults')}
              >
                {t('Reset')}
              </button>
            )}
          </div>
          {qualityExpanded && (
            <div className={rowsClass('effect-quality-params')}>
              {/* Quality params have no max limit when dragging */}
              {qualityParams.map(([paramName, paramDef]) => row(paramName, paramDef, true))}
              <div className="effect-quality-warning">
                {t('High values may cause slowdowns')}
              </div>
            </div>
          )}
        </div>
      )}

      {ExtraControls && (
        <div className="effect-extra-controls">
          <Suspense fallback={null}>
            <ExtraControls effectInstanceId={effect.id} effectId={effect.type} params={effect.params} onChange={onChange} clipId={clipId} />
          </Suspense>
        </div>
      )}
    </>
  );
}

interface EffectsTabProps {
  clipId: string;
  effects: Array<{ id: string; name: string; type: string; enabled: boolean; params: EffectParamsRecord;
    operatorGraph?: import('../../../types/operatorGraph').EffectOperatorGraph }>;
  isAudioClip?: boolean;
}

interface EffectsTabCatalogProps {
  clipId: string;
  groups: EffectCatalogGroup[];
  footnote?: string;
  onSelect: (effectId: string) => void;
}

/** The + Add Effect catalog. Only it follows the playhead (its tile frame), in 1/30 s steps. */
const EffectsTabCatalog = memo(function EffectsTabCatalog({ clipId, groups, footnote, onSelect }: EffectsTabCatalogProps) {
  const sourceFrame = useTimelineStore(state => Math.floor(state.playheadPosition * 30));
  return <EffectCatalogPicker groups={groups} footnote={footnote} sourceFrameId={`${clipId}:${sourceFrame}`} onSelect={onSelect} />;
});

/** Memoised: the selected clip's `effects` array keeps its identity across transform edits and playhead ticks. */
export const EffectsTab = memo(function EffectsTab({ clipId, effects, isAudioClip }: EffectsTabProps) {
  const [showAudioEffects, setShowAudioEffects] = useState(false);
  const audioMode = Boolean(isAudioClip || showAudioEffects);
  // Reactive data - subscribe to specific values only: this clip, its linked clip and its keyframes,
  // not the whole clips array (an edit of another clip must not rebuild every effect's controls).
  const clip = useTimelineStore(state => state.clips.find(c => c.id === clipId));
  const linkedClip = useTimelineStore(state => (clip?.linkedClipId
    ? state.clips.find(candidate => candidate.id === clip.linkedClipId)
    : state.clips.find(candidate => candidate.linkedClipId === clipId)));
  const clipKeyframeList = useTimelineStore(state => state.clipKeyframes?.get(clipId));
  // The playhead matters only when something time-dependent drives the shown values.
  const readsPlayhead = effectsDependOnPlayhead(clip, clipKeyframeList);
  const playheadPosition = useTimelineStore(state => (readsPlayhead ? state.playheadPosition : 0));
  // Live MIDI values (midiLiveValues.ts) change the shown values without a store change.
  useMIDILiveClipRevision(clipId);
  const effectOrbitTarget = useEngineStore(state => state.effectOrbitTarget);
  const setEffectOrbitTarget = useEngineStore(state => state.setEffectOrbitTarget);
  // Actions from getState() - stable, no subscription needed
  const { addClipEffect, addKeyframe, removeClipEffect, setClipEffectEnabled, reorderClipEffect, getInterpolatedEffects } = useTimelineStore.getState();

  // Drag-and-drop reorder state
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const [collapsedEffectIds, setCollapsedEffectIds] = useState<Set<string>>(() => new Set());

  const previousEnabled = useRef(new Map<string, boolean>());
  useEffect(() => {
    const bypassed = effects.filter(effect => effect.enabled === false && previousEnabled.current.get(effect.id) !== false);
    previousEnabled.current = new Map(effects.map(effect => [effect.id, effect.enabled !== false]));
    if (bypassed.length) setCollapsedEffectIds(current => new Set([...current, ...bypassed.map(effect => effect.id)]));
  }, [effects]);

  const toggleEffectCollapsed = useCallback((effectId: string) => {
    setCollapsedEffectIds((current) => {
      const next = new Set(current);
      if (next.has(effectId)) {
        next.delete(effectId);
      } else {
        next.add(effectId);
      }
      return next;
    });
  }, []);

  const handleBatchStart = useCallback(() => startBatch('Adjust effect'), []);
  const handleBatchEnd = useCallback(() => endBatch(), []);
  const audioClip = clip ? resolveLinkedAudioClip(clip, linkedClip) : undefined;
  const hasColorEntry = Boolean(clip?.colorCorrection || clip?.nodeGraph?.forcedBuiltIns?.includes('color'));
  const isMotionAdjustmentClip = clip?.source?.type === 'motion-adjustment';
  const clipLocalTime = clip && readsPlayhead ? playheadPosition - clip.startTime : 0;
  let interpolatedEffects = effects, controlError = '';
  try { interpolatedEffects = getInterpolatedEffects(clipId, clipLocalTime); }
  catch (error) { controlError = error instanceof Error ? error.message : String(error); }
  const handleAddParticleDisintegrateOutro = useCallback(() => {
    if (!clip) return;
    startBatch('Add particle disintegrate out');
    try {
      addParticleDisintegrateOutroPreset({
        clipId,
        clipDuration: clip.duration,
        addClipEffect,
        addKeyframe,
      });
      trackEditorControlCommitted({
        area: 'effect',
        controlId: 'particle-disintegrate-out',
        controlKind: 'button',
        inputMethod: 'click',
        interaction: 'add',
        itemId: 'particle-disintegrate-out',
        itemKind: 'preset',
      });
    } finally {
      endBatch();
    }
  }, [addClipEffect, addKeyframe, clip, clipId]);

  // Effects grouped by category from the registry (video effects only). Adjustment layers list every
  // effect they admit; the few that need a source clip of their own are named under the grid.
  const { effectCategories, unavailableNote } = useMemo(() => adjustmentEffectCatalog(getCategoriesWithEffects(), isMotionAdjustmentClip), [isMotionAdjustmentClip]);
  const handleCatalogSelect = useCallback((effectId: string) => {
    addClipEffect(clipId, effectId as EffectType);
    trackEditorControlCommitted({
      area: 'effect',
      controlId: 'effect-catalog',
      controlKind: 'select',
      inputMethod: 'select',
      interaction: 'add',
      itemId: effectId,
      itemKind: 'effect',
    });
  }, [addClipEffect, clipId]);

  // Video effects only (exclude audio effects from the list)
  const videoEffects = useMemo(() =>
    effects.filter(e => !isAudioEffect(e.type as EffectType)),
    [effects]
  );
  const colorStackIndex = hasColorEntry
    ? Math.min(videoEffects.length, Math.max(0, Math.trunc(clip?.colorCorrection?.stackIndex ?? 0)))
    : -1;

  return (
    <div className="properties-tab-content effects-tab transform-tab-compact" onPointerUp={event => {
      // Leave numeric editing and native select popups alone; clear transient button focus only.
      if (event.target instanceof Element) event.target.closest<HTMLElement>('button,input[type="checkbox"]')?.blur();
    }}>
      <div className="effect-add-row">
        <div className="effect-mode-toggle" role="group" aria-label={t('Effect type')}>
          <button type="button" className={`effect-mode-btn${!audioMode ? ' active' : ''}`}
            aria-pressed={!audioMode} disabled={isAudioClip} onClick={() => setShowAudioEffects(false)}>{t('Video')}</button>
          <button type="button" className={`effect-mode-btn${audioMode ? ' active' : ''}`}
            aria-pressed={audioMode} title={t('Show audio effects')} onClick={() => setShowAudioEffects(true)}>{t('Audio')}</button>
        </div>
        <span className="effect-mode-label">{audioMode ? t('Audio effects') : t('Video effects')}</span>
      </div>
      {!audioMode && <ColorLabelGroupInfo clipId={clipId} subject="effects" />}
      {!audioMode && clip && <LandmarkTrackingControls clipId={clipId} />}
      {!audioMode && (
        <EffectsTabCatalog clipId={clipId} groups={effectCategories} footnote={unavailableNote} onSelect={handleCatalogSelect} />
      )}
      {!audioMode && <div className="effect-add-row">
        {!isAudioClip && (
          <>
            {!isMotionAdjustmentClip && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={!clip}
                onClick={handleAddParticleDisintegrateOutro}
                title={t('Add particle disintegrate outro')}
              >
                {t('Particle Out')}
              </button>
            )}
            {isMotionAdjustmentClip && (
              <span className="effect-mode-label">{t('Effects process the layers below')}</span>
            )}
          </>
        )}
      </div>}
      {!audioMode && clip && isMotionAdjustmentClip && <MotionAdjustmentLayerNotice clip={clip} />}

      {audioMode ? (
        audioClip ? <>
          {audioClip.id !== clipId && <p className="effect-info">{t('Linked audio: {name}', { name: audioClip.name })}</p>}
          <VolumeTab key={audioClip.id} clipId={audioClip.id} effects={audioClip.effects ?? []} />
        </> : <div className="panel-empty"><p>{t('This clip has no audio source.')}</p></div>
      ) : (
        <div className="effects-list">
          {controlError && <p role="alert" className="parameter-source-error">{controlError}</p>}
          {clip && colorStackIndex === 0 && <ColorGraphEffectEntry key={clipId} clip={clip} visualEffectCount={videoEffects.length} />}
          {videoEffects.length === 0 && !hasColorEntry && <div className="panel-empty"><p>{t('No effects applied')}</p></div>}
          {videoEffects.map((effect, idx) => {
            const interpolated = interpolatedEffects.find(e => e.id === effect.id) || effect;
            const effectDef = EFFECT_REGISTRY.get(effect.type);
            // Missing parameters show what renders: a saved instance's legacy value, else the default.
            const primitiveParams = toPrimitiveEffectParams(
              interpolated.params,
              effectDef ? getRenderedDefaultParams(effect.type) : {},
            );
            const isEnabled = effect.enabled !== false; // default to true if undefined
            const isOrbitActive = effectOrbitTarget?.clipId === clipId && effectOrbitTarget.effectId === effect.id;
            const isDragging = dragIdx === idx;
            const isDropTarget = dropIdx === idx;
            const isCollapsed = collapsedEffectIds.has(effect.id);
            return (<Fragment key={effect.id}>
              <div
                className={`effect-item ${!isEnabled ? 'bypassed' : ''} ${isDragging ? 'dragging' : ''} ${isDropTarget ? 'drop-target' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropIdx(idx);
                }}
                onDragLeave={() => { if (dropIdx === idx) setDropIdx(null); }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromIdx = dragIdx ?? parseInt(e.dataTransfer.getData('text/plain'), 10);
                  const movedEffect = videoEffects[fromIdx];
                  const targetIndex = effects.findIndex(candidate => candidate.id === effect.id);
                  if (movedEffect && fromIdx !== idx && targetIndex >= 0) {
                    startBatch('Reorder effect');
                    reorderClipEffect(clipId, movedEffect.id, targetIndex);
                    endBatch();
                    trackEditorControlCommitted({
                      area: 'effect',
                      controlId: 'effect-stack-order',
                      controlKind: 'drag',
                      inputMethod: 'drag',
                      interaction: 'reorder',
                      itemId: movedEffect.type,
                      itemKind: 'effect',
                    });
                  }
                  setDragIdx(null);
                  setDropIdx(null);
                }}
                onDragEnd={() => { setDragIdx(null); setDropIdx(null); }}
              >
                <div className="effect-header">
                  <span
                    className="effect-drag-handle"
                    title={t('Drag to reorder')}
                    draggable
                    onDragStart={(e) => {
                      setDragIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                  >&#x2630;</span>
                  <button
                    type="button"
                    className="effect-collapse-toggle"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleEffectCollapsed(effect.id)}
                    title={isCollapsed ? t('Expand {name}', { name: getEffectDisplayName(effect) }) : t('Collapse {name}', { name: getEffectDisplayName(effect) })}
                  >
                    <span className="effect-collapse-chevron" aria-hidden="true">
                      {isCollapsed ? '\u25B6' : '\u25BC'}
                    </span>
                    <span className="effect-name">{getEffectDisplayName(effect)}</span>
                  </button>
                  <button
                    className={`effect-bypass-btn ${!isEnabled ? 'bypassed' : ''}`}
                    onClick={() => {
                      setClipEffectEnabled(clipId, effect.id, !isEnabled);
                      trackEditorControlCommitted({
                        area: 'effect',
                        controlId: 'effect-enabled',
                        controlKind: 'toggle',
                        inputMethod: 'click',
                        interaction: isEnabled ? 'disable' : 'enable',
                        itemId: effect.type,
                        itemKind: 'effect',
                      });
                    }}
                    title={isEnabled ? t('Bypass effect') : t('Enable effect')}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                      {isEnabled ? (
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      ) : (
                        <circle cx="12" cy="12" r="10" strokeDasharray="4 4" />
                      )}
                      {isEnabled && <polyline points="22 4 12 14.01 9 11.01" />}
                    </svg>
                  </button>
                  {effectDef && 'cameraInteraction' in effectDef && effectDef.cameraInteraction && isEnabled && !clip?.is3D && (
                    <button
                      className={`effect-bypass-btn ${isOrbitActive ? '' : 'bypassed'}`}
                      onClick={() => setEffectOrbitTarget(isOrbitActive ? null : { clipId, effectId: effect.id })}
                      title={t('Orbit in Preview: drag/touch = orbit, Shift+drag or two-finger move = pan, wheel/pinch = distance')}
                    >
                      {t('Orbit')}
                    </button>
                  )}
                  <button className="btn btn-sm btn-danger" aria-label={t('Remove {name}', { name: getEffectDisplayName(effect) })}
                    title={t('Remove effect')} onClick={() => {
                    removeClipEffect(clipId, effect.id);
                    trackEditorControlCommitted({
                      area: 'effect',
                      controlId: 'effect-remove',
                      controlKind: 'button',
                      inputMethod: 'click',
                      interaction: 'remove',
                      itemId: effect.type,
                      itemKind: 'effect',
                    });
                  }}>×</button>
                </div>
                <EffectGpuFailureNotice effectType={effect.type} />
                {isMotionAdjustmentClip && <MotionAdjustmentEffectNotice clipId={clipId} effect={interpolated} />}
                <EffectParamRangeNotice effectType={effect.type} params={primitiveParams} graph={effect.operatorGraph} />
                {!isCollapsed && (
                  <div className="effect-params">
                    <EffectStyleRow clipId={clipId} effect={effect} />
                    <EffectPresetRow clipId={clipId} effect={effect} />
                    <EffectParams
                      effect={{ ...effect, params: primitiveParams }}
                      onDragStart={handleBatchStart}
                      onDragEnd={handleBatchEnd}
                      clipId={clipId}
                    />
                  </div>
                )}
              </div>
              {clip && colorStackIndex === idx + 1 && <ColorGraphEffectEntry clip={clip} visualEffectCount={videoEffects.length} />}
            </Fragment>);
          })}
        </div>
      )}
    </div>
  );
});
