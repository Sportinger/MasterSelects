import { readTimelineRuntimeState } from '../../../../services/timeline/timelineRuntimeCoordinator';
import { useMemo, useState } from 'react';
import type { AnimatableProperty } from '../../../../types/animationProperties';
import type { Keyframe } from '../../../../types/keyframes';
import type { TimelineClip } from '../../../../types/timeline';
import type { KeyframeNodeDefinition } from '../../../../types/keyframeNode';
import { useTimelineStore } from '../../../../stores/timeline';
import { startBatch, endBatch } from '../../../../stores/historyStore';
import { changeKeyframeNode, connectKeyframeNode, disconnectKeyframeNode, removeKeyframeNode } from '../../../../services/nodeGraph/keyframeNodeActions';
import { keyframeNodeParameters, type KeyframeNodeParameter } from '../../../../services/nodeGraph/keyframeNodeParameters';
import { clipLocalToKeyframeTime, getKeyframeTimeBasis, keyframeTimeToClipLocal } from '../../../../services/flock/time/flockKeyframeTime';
import { interpolateKeyframes } from '../../../../utils/keyframeInterpolation';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveInspectorSection } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../../properties/resolveInspector/ResolveInspectorNumberRow';
import { ResolveWrappingNumberRow } from '../../properties/ResolveWrappingNumberRow';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import { KeyframeCurve } from './KeyframeNodeCurve';
import { KeyframeDiamondIcon } from '../../properties/KeyframeDiamondIcon';
import { t as translate } from '../../../../i18n';
import { nodeText } from '../nodeText';
import { effectParamLabel } from '../../properties/effectParamLabel';

const EMPTY: Keyframe[] = [];
const EASINGS = [
  { value: 'linear', label: translate('linear') }, { value: 'ease-in', label: translate('ease-in') },
  { value: 'ease-out', label: translate('ease-out') }, { value: 'ease-in-out', label: translate('ease-in-out') },
  { value: 'bezier', label: translate('bezier') }, { value: 'hold', label: translate('hold') },
];

function keyframeTimeHint(source: boolean, time: string, cable: boolean): string {
  if (cable) return source
    ? translate('Source time: {time} s · Bake cables after editing for playback and export.', { time })
    : translate('Clip time: {time} s · Bake cables after editing for playback and export.', { time });
  return source ? translate('Source time: {time} s', { time }) : translate('Clip time: {time} s', { time });
}

export function KeyframeNodeInspector({ clip, nodeId }: { clip: TimelineClip; nodeId: string }) {
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState('');
  const keys = useTimelineStore(s => s.clipKeyframes.get(clip.id) ?? EMPTY);
  const locked = useTimelineStore(s => s.isExporting || Boolean(s.tracks.find(t => t.id === clip.trackId)?.locked));
  const parameters = useMemo(() => keyframeNodeParameters(clip), [clip]);
  const node = clip.nodeGraph?.keyframeNodes?.find(n => n.id === nodeId);
  if (!node) return null;
  const safely = (label: string, action: () => void) => {
    const batch = startBatch(label);
    try { action(); setMessage(''); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { if (batch.opened) endBatch(); }
  };
  const occupied = new Set(clip.nodeGraph?.keyframeNodes?.filter(n => n.id === node.id || n.presentation === 'node'
    || n.channels.some(c => c.targets.length > 0)).flatMap(n => n.channels.flatMap(c => [c.property, ...c.targets.map(t => t.property)])));
  const available = parameters.filter(p => !occupied.has(p.property) && `${p.group} ${p.label} ${nodeText(p.group)} ${effectParamLabel(p)} ${p.property}`.toLowerCase().includes(filter.toLowerCase()));
  return <div className="keyframe-node-inspector" onClick={event => {
    if (event.detail > 0 && event.target instanceof Element && !event.target.closest('.inspector-select')) event.target.closest<HTMLButtonElement>('button')?.blur();
  }}>
    <ResolveInspectorSection title={translate('Keyframe Node')} indicator="none">
      <ResolveInspectorRow label={translate('Name')}><input className="keyframe-node-name" aria-label={translate('Keyframe node name')} defaultValue={node.label} key={node.id + node.label}
        disabled={locked} onBlur={event => { if (event.target.value.trim() && event.target.value !== node.label) safely('Rename keyframe node', () => changeKeyframeNode(clip.id, node.id, { label: event.target.value.trim() })); }} /></ResolveInspectorRow>
      <p className="keyframe-node-hint">{translate('These are the same keyframes as in the timeline. Linked parameters share a curve; edits in either view update every target.')}</p>
      <ResolveInspectorRow label={translate('Find parameter')}><input className="keyframe-node-name" aria-label={translate('Find animation parameter')} value={filter} onChange={e => setFilter(e.target.value)} /></ResolveInspectorRow>
      <ResolveInspectorRow label={translate('Add channel')}><InspectorSelect ariaLabel={translate('Add animation channel')} value="" disabled={locked}
        options={[{ value: '', label: translate('Choose parameter…') }, ...available.map(p => ({ value: p.property, label: `${nodeText(p.group)} / ${effectParamLabel(p)}` }))]}
        onChange={property => { if (property) safely('Add animation channel', () => connectKeyframeNode(clip.id, node.id, property as AnimatableProperty)); }} /></ResolveInspectorRow>
    </ResolveInspectorSection>
    {node.channels.map(channel => <KeyframeChannelEditor key={channel.id} clip={clip} node={node} channelId={channel.id} keys={keys}
      parameters={parameters} available={available} locked={locked} safely={safely} />)}
    {message && <p className="keyframe-node-hint" role="alert">{message}</p>}
    <button type="button" className="node-workspace-secondary-action" disabled={locked}
      onClick={() => safely('Remove keyframe node', () => removeKeyframeNode(clip.id, node.id))}>{translate('Remove node · keep animation')}</button>
  </div>;
}

export function KeyframeChannelEditor({ clip, node, channelId, keys, parameters, available, locked, safely, embedded = false }: {
  clip: TimelineClip; node: KeyframeNodeDefinition; channelId: string; keys: Keyframe[];
  parameters: KeyframeNodeParameter[]; available: KeyframeNodeParameter[]; locked: boolean;
  safely: (label: string, action: () => void) => void;
  embedded?: boolean;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [target, setTarget] = useState('');
  const [mapped, setMapped] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState(0);
  const playhead = useTimelineStore(s => s.playheadPosition);
  const channel = node.channels.find(c => c.id === channelId)!;
  const parameter = parameters.find(p => p.property === channel.property);
  const parameterName = parameter ? effectParamLabel(parameter) : channel.property;
  const linkedName = (property: string) => { const linked = parameters.find(p => p.property === property); return linked ? effectParamLabel(linked) : property; };
  const state = readTimelineRuntimeState(useTimelineStore);
  const local = Math.max(0, Math.min(clip.duration, playhead - clip.startTime));
  const time = clipLocalToKeyframeTime(clip, channel.property, local, state.getSourceTimeForClip);
  const curve = keys.filter(k => k.property === channel.property).toSorted((a, b) => a.time - b.time);
  const selected = curve.find(k => k.id === selectedId) ?? curve.find(k => Math.abs(k.time - time) < 0.001) ?? curve[0];
  const value = interpolateKeyframes(keys, channel.property, time, parameter?.value ?? 0);
  const range = { min: parameter?.min ?? Math.min(-1, value * 2), max: parameter?.max ?? Math.max(1, value * 2), step: parameter?.step ?? 0.01 };
  // A cyclic parameter (Hue Shift) keeps keys past one turn: its slider is one turn, its field has no limit.
  const ValueRow = parameter?.wraps ? ResolveWrappingNumberRow : ResolveInspectorNumberRow;
  // Typed keys may go past the slider up to the render range (renderMin/renderMax), like the card's field.
  const limits = parameter?.wraps ? {} : { hardMin: parameter?.hardMin, hardMax: parameter?.hardMax, numberMin: parameter?.hardMin, numberMax: parameter?.hardMax };
  const selectedLocal = selected ? keyframeTimeToClipLocal(clip, selected, state.getSourceTimeForClip) : null;
  const isCable = [channel.property, ...channel.targets.map(t => t.property)].some(p => clip.effects.some(e => e.type === 'face-cables' && p.startsWith(`effect.${e.id}.`)));
  const addKey = (newValue: number) => safely('Set animation keyframe', () => {
    state.addKeyframe(clip.id, channel.property, parameter?.discrete ? Number(newValue >= 0.5) : newValue, local);
    if (parameter?.discrete) {
      const key = readTimelineRuntimeState(useTimelineStore).clipKeyframes.get(clip.id)?.find(k => k.property === channel.property && Math.abs(k.time - time) < 0.001);
      if (key) state.updateKeyframe(key.id, { hold: true });
    }
  });
  const openCurve = () => {
    state.selectClip(clip.id);
    if (!state.isTrackExpanded(clip.trackId)) state.toggleTrackExpanded(clip.trackId);
    if (!state.isCurveExpanded(clip.trackId, channel.property)) state.toggleCurveExpanded(clip.trackId, channel.property);
  };
  return <ResolveInspectorSection title={parameterName} indicator="none" headerActions={!embedded &&
    <ResolveInspectorIconButton ariaLabel={translate('Disconnect {name}', { name: parameterName })} disabled={locked}
      title={translate('Disconnect this channel; keep its animation')} onClick={() => safely('Disconnect animation', () => disconnectKeyframeNode(clip.id, node.id, channel.property))}>×</ResolveInspectorIconButton>
  }>
    {!parameter && <p className="keyframe-node-hint" role="status">{translate('The source parameter is missing. Disconnect this channel to keep the remaining animation.')}</p>}
    <KeyframeCurve clip={clip} property={channel.property} value={parameter?.value} />
    <ValueRow label={translate('At playhead')} ariaLabel={translate('{name} at playhead', { name: parameterName })} value={value} defaultValue={parameter?.defaultValue ?? 0}
      {...range} {...limits} disabled={locked || !parameter} onChange={addKey}
      keyframeToggle={<ResolveInspectorIconButton ariaLabel={translate('Add keyframe at playhead')} disabled={locked || !parameter} onClick={() => addKey(value)}>
        <KeyframeDiamondIcon />
      </ResolveInspectorIconButton>} />
    <p className="keyframe-node-hint">{keyframeTimeHint(getKeyframeTimeBasis(channel.property) === 'source', time.toFixed(3), isCable)}</p>
    <ResolveInspectorRow label={translate('Keyframe')}><InspectorSelect ariaLabel={translate('Select animation keyframe')} value={selected?.id ?? ''}
      options={curve.map(k => ({ value: k.id, label: `${k.time.toFixed(3)} s · ${Number(k.value.toFixed(3))}` }))} onChange={setSelectedId} /></ResolveInspectorRow>
    {selected && <>
      <ResolveInspectorNumberRow label={translate('Time')} ariaLabel={translate('Keyframe clip time')} value={selectedLocal ?? 0} defaultValue={0} min={0} max={clip.duration} hardMin={0} hardMax={clip.duration} step={0.001}
        disabled={locked || selectedLocal === null} onChange={next => safely('Move animation keyframe', () => state.moveKeyframe(selected.id, next))} />
      <ValueRow label={translate('Value')} ariaLabel={translate('Keyframe value')} value={selected.value} defaultValue={parameter?.defaultValue ?? 0} {...range}
        {...limits} disabled={locked} onChange={next => safely('Edit animation keyframe', () => state.updateKeyframe(selected.id, { value: parameter?.discrete ? Number(next >= 0.5) : next }))} />
      <ResolveInspectorRow label={translate('Transition')}><InspectorSelect ariaLabel={translate('Keyframe transition')} disabled={locked || parameter?.discrete}
        value={selected.hold ? 'hold' : selected.easing} options={EASINGS}
        onChange={easing => safely('Edit keyframe transition', () => state.updateKeyframe(selected.id, {
          easing: easing === 'hold' ? 'linear' : easing, hold: easing === 'hold',
          ...(easing !== 'bezier' ? { handleIn: undefined, handleOut: undefined } : {}),
        }))} /></ResolveInspectorRow>
      <div className="keyframe-node-link">
        <button type="button" className="node-workspace-secondary-action" onClick={() => { if (selectedLocal !== null) state.setPlayheadPosition(clip.startTime + selectedLocal); }}>{translate('Go to keyframe')}</button>
        <ResolveInspectorIconButton ariaLabel={translate('Delete selected animation keyframe')} disabled={locked}
          onClick={() => safely('Delete animation keyframe', () => state.removeKeyframe(selected.id))}>×</ResolveInspectorIconButton>
      </div>
    </>}
    <button type="button" className="node-workspace-secondary-action" onClick={openCurve}>{translate('Show timeline keys')}</button>
    {!embedded && <>{channel.targets.map(link => <div className="keyframe-node-link" key={link.property}>
      <span>{linkedName(link.property)}{link.scale !== 1 || link.offset !== 0 ? ` · ×${link.scale} + ${link.offset}` : ''}</span>
      <ResolveInspectorIconButton ariaLabel={translate('Unlink {name}', { name: link.property })} disabled={locked} onClick={() => safely('Unlink animation', () => disconnectKeyframeNode(clip.id, node.id, link.property))}>×</ResolveInspectorIconButton>
    </div>)}
    <ResolveInspectorRow label={translate('Link parameter')}><InspectorSelect ariaLabel={translate('Link parameter to {name}', { name: parameterName })} value={target} disabled={locked}
      options={[{ value: '', label: translate('Choose target…') }, ...available.map(p => ({ value: p.property, label: `${nodeText(p.group)} / ${effectParamLabel(p)}` }))]} onChange={setTarget} /></ResolveInspectorRow>
    {target && <>
      <ResolveInspectorRow label={translate('Mapping')}><InspectorSelect ariaLabel={translate('Animation value mapping')} value={mapped ? 'mapped' : 'same'}
        options={[{ value: 'same', label: translate('Same values') }, { value: 'mapped', label: translate('Scale + offset') }]} onChange={v => setMapped(v === 'mapped')} /></ResolveInspectorRow>
      {mapped && <>
        <ResolveInspectorNumberRow label={translate('Scale')} value={scale} defaultValue={1} min={-10} max={10} step={0.01} onChange={setScale} />
        <ResolveInspectorNumberRow label={translate('Offset')} value={offset} defaultValue={0} min={-100} max={100} step={0.01} onChange={setOffset} />
      </>}
      <button type="button" className="node-workspace-secondary-action" disabled={locked} onClick={() => safely('Link animation parameter', () => {
        connectKeyframeNode(clip.id, node.id, target as AnimatableProperty, channel.id, mapped ? { scale, offset } : undefined); setTarget('');
      })}>{keys.some(k => k.property === target) ? translate('Link curve · replace target animation') : translate('Link curve')}</button>
    </>}</>}
  </ResolveInspectorSection>;
}
