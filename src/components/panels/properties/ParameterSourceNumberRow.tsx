import { useMemo, useState, useSyncExternalStore } from 'react';
import { getLiveColorPreview, subscribeLiveColorPreview } from '../../../services/colorGrades/liveColorPreview';
import { useTimelineStore } from '../../../stores/timeline';
import { useDockStore } from '../../../stores/dockStore';
import { createParameterSourceEvaluator } from '../../../services/parameterSources/parameterSourceEvaluation';
import { getParameterSourceTarget, isParameterNodeDriven } from '../../../services/parameterSources/parameterSourceTargets';
import { addParameterSource, setParameterBaseValue, setParameterSourceBinding } from '../../../services/parameterSources/parameterSourceActions';
import { getControlOperator } from '../../../services/parameterSources/controlOperators';
import { requestNodeAnimation } from '../../../services/nodeGraph/nodeWorkspaceNavigation';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { ResolveWrappingNumberRow } from './ResolveWrappingNumberRow';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveNodeSourceIcon } from './resolveInspector/ResolveInspectorPrimitives';
import { KeyframeToggle } from './shared';
import type { AnimatableProperty } from '../../../types/animationProperties';
import type { ParamDisplay } from '../../../effects/paramDisplay';
import './ParameterSourceControls.css';
import { t } from '../../../i18n';
import { effectParamLabel } from './effectParamLabel';
import { nodeText } from '../../../services/nodeGraph/nodeText';

export function ParameterSourceNumberRow({ clipId, property, disabled = false, display }: {
  clipId: string; property: string; disabled?: boolean; display?: ParamDisplay;
}) {
  const storedClip = useTimelineStore(state => state.clips.find(item => item.id === clipId));
  // A slider being dragged shows its live grade, which reaches the store on release.
  const liveColor = useSyncExternalStore(subscribeLiveColorPreview, () => getLiveColorPreview(clipId), () => undefined);
  const clip = useMemo(() => storedClip && liveColor ? { ...storedClip, colorCorrection: liveColor } : storedClip, [liveColor, storedClip]);
  const keys = useTimelineStore(state => state.clipKeyframes.get(clipId));
  const playhead = useTimelineStore(state => state.playheadPosition);
  const locked = useTimelineStore(state => state.isExporting || state.tracks.some(track => track.id === clip?.trackId && track.locked));
  const [open, setOpen] = useState(false), [message, setMessage] = useState('');
  const target = clip && getParameterSourceTarget(clip, property);
  if (!clip || !target) return null;
  const binding = clip.nodeGraph?.parameterSources?.targets[property];
  const driven = isParameterNodeDriven(clip, property), readOnly = disabled || locked;
  let value = target.value, error = '', kind = t('Fixed');
  try {
    const result = createParameterSourceEvaluator(clip, keys ?? [], Math.max(0, Math.min(clip.duration, playhead - clip.startTime))).resolve(property);
    value = result.value; kind = result.kind === 'node' ? t('Node') : result.kind === 'keyframes' ? t('Keys') : t('Fixed');
  } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); kind = t('Error'); }
  // Display units only (the caller's, else the target's: Hue Shift turns as degrees); stored values stay in the target's unit.
  const shownAs = display ?? target.display, scale = shownAs?.scale ?? 1;
  const scaled = (limit: number | undefined) => limit === undefined ? undefined : limit * scale;
  const safely = (action: () => void) => { try { action(); setMessage(''); } catch (failure) { setMessage(failure instanceof Error ? failure.message : String(failure)); } };
  const nodes = clip.nodeGraph?.parameterSources?.graph.nodes ?? [];
  const selection = driven ? `node:${binding!.source!.nodeId}|${binding!.source!.portId}` : binding?.localMode === 'constant' ? 'fixed' : 'auto';
  const navigate = (id: string) => { requestNodeAnimation(clipId, id, false); useDockStore.getState().activatePanelType('node-workspace'); };
  // The quiet source icon in the action column opens the Source menu on every row. The text line below
  // shows only what differs from a plain row: a driving node, a fixed value that ignores its keys, or a
  // failing source. An undriven row otherwise looks like every other row.
  const fixed = binding?.localMode === 'constant';
  const showStatus = driven || !!error || fixed;
  const sourceButton = <ResolveInspectorIconButton ariaLabel={t('Source of {name}', { name: effectParamLabel(target) })} expanded={open}
    className={`parameter-source-button${driven || fixed ? ' transform-node-source-button' : ''}${error ? ' has-error' : ''}`}
    title={driven ? t('Source: a node drives this value. Change or go to the source')
      : fixed ? t('Source: fixed value, keys ignored. Change the source')
      : t('Source: let an LFO, a value node or keyframes drive this value, or fix it')}
    onClick={() => setOpen(previous => !previous)}><ResolveNodeSourceIcon /></ResolveInspectorIconButton>;
  const row = { label: effectParamLabel(target), ariaLabel: effectParamLabel(target), value: value * scale, defaultValue: target.defaultValue * scale,
    min: target.min * scale, max: target.max * scale, step: shownAs?.step ?? target.step * scale, suffix: shownAs?.suffix, decimals: shownAs?.decimals,
    disabled: readOnly || driven || !!error, persistenceKey: `parameter.${property}`,
    // MIDI Learn in stored units, like the plain effect row (L16). A node-driven value takes no MIDI, so no Learn there.
    midiTarget: driven || error ? null : { clipId, property, label: target.label, currentValue: value, min: target.min, max: target.max },
    onReset: (next: number) => safely(() => { if (!readOnly && !driven) setParameterBaseValue(clipId, property, next / scale); }),
    onChange: (next: number) => safely(() => {
      if (readOnly || driven) return;
      useTimelineStore.getState().setPropertyValue(clipId, property as AnimatableProperty, next / scale);
    }),
    keyframeToggle: !readOnly && !driven && !error && !fixed
      ? <KeyframeToggle clipId={clipId} property={property as AnimatableProperty} value={value} /> : undefined,
    actions: sourceButton };
  return <div className="parameter-source-control" onPointerUp={event => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (button) requestAnimationFrame(() => { if (document.activeElement === button) button.blur(); });
  }}>
    {/* A cyclic target (Hue Shift) puts its handle at its place on one turn and types without a limit. */}
    {target.wraps ? <ResolveWrappingNumberRow {...row} />
      : <ResolveInspectorNumberRow {...row} hardMin={scaled(target.hardMin)} hardMax={scaled(target.hardMax)} />}
    {showStatus && <div className="parameter-source-status">
      <button type="button" aria-expanded={open} title={t('Parameter source: {kind}', { kind })} onClick={() => setOpen(previous => !previous)}>{t('{kind} · Source', { kind })}</button>
      {driven && <button type="button" onClick={() => navigate(binding!.source!.nodeId)}>{t('Go to source')}</button>}
    </div>}
    {open && <>
      <ResolveInspectorRow label={t('Source')}><InspectorSelect ariaLabel={t('{name} source', { name: effectParamLabel(target) })} disabled={readOnly} value={selection}
        options={[{ value: 'auto', label: t('Local value / keyframes') }, { value: 'fixed', label: t('Fixed (keep keys)') },
          ...nodes.flatMap(node => {
            const definition = getControlOperator(node.operator), name = `${definition ? nodeText(definition.label) : node.operator} · ${node.id.slice(-6)}`;
            const ports = definition?.outputs ?? [{ id: 'value', label: t('Value') }];
            return ports.map(port => ({ value: `node:${node.id}|${port.id}`, label: ports.length > 1 ? `${name} / ${nodeText(port.label)}` : name }));
          }),
          ...['control.lfo', 'values.number', 'control.keyframes'].map(operator => ({ value: `add:${operator}`, label: t('New {name}', { name: nodeText(getControlOperator(operator)!.label) }) }))]}
        onChange={next => safely(() => {
          if (next.startsWith('add:')) navigate(addParameterSource(clipId, property, next.slice(4)));
          else if (next.startsWith('node:')) {
            const [nodeId, portId = 'value'] = next.slice(5).split('|');
            setParameterSourceBinding(clipId, property, { source: { nodeId, portId }, enabled: true, exposed: true });
          }
          else setParameterSourceBinding(clipId, property, { enabled: false, localMode: next === 'fixed' ? 'constant' : 'auto' });
        })} /></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Graph input')} actions={<ResolveInspectorIconButton ariaLabel={t('Show parameter in Nodes')} onClick={() => {
        const ownerId = property.startsWith('effect.') ? `effect-${property.split('.')[1]}` : 'color';
        requestNodeAnimation(clipId, binding?.source?.nodeId ?? ownerId, false); useDockStore.getState().activatePanelType('node-workspace');
      }}>↗</ResolveInspectorIconButton>}>
        <button type="button" className="resolve-inspector-icon-button resolve-inspector-text-button" disabled={readOnly || !!binding?.source} onClick={() => safely(() => setParameterSourceBinding(clipId, property, { exposed: binding?.exposed === false }))}>
          {binding?.source ? t('Connected port is visible') : binding?.exposed === false ? t('Show port') : t('Hide unused port')}
        </button>
      </ResolveInspectorRow>
      {driven && <p className="effect-info">{t('Driven by a node. Local value and keys are preserved; switch to local to edit them.')}</p>}
    </>}
    {(error || message) && <p role="alert" className="parameter-source-error">{error || message}</p>}
  </div>;
}
