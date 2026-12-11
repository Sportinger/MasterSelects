import { useState } from 'react';
import type { NodeGraphNode } from '../../../../types/nodeGraph';
import type { BeatDistributeRule } from '../../../../types/compositionGraph';
import type { TimelineClip } from '../../../../types/timeline';
import { useTimelineStore } from '../../../../stores/timeline';
import { useMediaStore } from '../../../../stores/mediaStore';
import { ResolveInspectorSection, ResolveInspectorRow, ResolveInspectorIconButton } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../../properties/resolveInspector/ResolveInspectorNumberRow';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import { BeatRuleInspector, CreateBeatRuleControl } from './rules/BeatRuleInspector';
import { applyCompositionTimeEdit, changeCompositionClipSpeed, moveCompositionClip } from './compositionTimelineEdits';
import { goToCompositionParentClip } from './compositionParentNavigation';
import { plural, t } from '../../../../i18n';
import { nodeText } from '../nodeText';
import { getTransition } from '../../../../transitions';

const TRACK_TYPE_LABELS = { video: t('Video'), audio: t('Audio'), midi: t('MIDI'), score: t('Score') } as const;
const transitionName = (type: string) => { const definition = getTransition(type); return definition ? t(definition.name) : type; };

export function CompositionNodeInspector({ node, clipIds, onOpen }: {
  node: NodeGraphNode | null; clipIds: readonly string[]; onOpen: (node: NodeGraphNode) => void;
}) {
  const clips = useTimelineStore(state => state.clips);
  const tracks = useTimelineStore(state => state.tracks);
  const binding = node?.binding;
  const clip = binding?.kind === 'composition-clip' || binding?.kind === 'composition-time-chain'
    ? clips.find(candidate => candidate.id === binding.clipId) : undefined;
  const track = binding?.kind === 'composition-track' ? tracks.find(candidate => candidate.id === binding.trackId) : undefined;
  const transition = binding?.kind === 'composition-transition'
    ? clips.find(candidate => candidate.id === binding.outgoingClipId)?.transitionOut : undefined;
  return <aside className="node-workspace-inspector node-composition-inspector" aria-label={t('Composition node inspector')}
    onClickCapture={event => {
      const button = (event.target as Element).closest('button');
      if (event.detail > 0 && button) button.blur();
    }}>
    <div className="node-workspace-inspector-header"><span>{t('Composition')}</span><h3>{node ? nodeText(node.label) : t('Select a node')}</h3></div>
    {clip && node && typeof node.params?.parentClipId === 'string' && typeof node.params.parentCompositionId === 'string'
      && <CompositionClipParent key={`${node.params.parentCompositionId}:${node.params.parentClipId}`} clip={clip}
        parentClipId={node.params.parentClipId} parentCompositionId={node.params.parentCompositionId} />}
    {binding?.kind === 'composition-clip' && binding.nestedCompositionId && <ResolveInspectorSection title={t('Nested composition')}>
      <ResolveInspectorRow label={t('Navigate')}><button type="button" className="node-workspace-toolbar-button" onClick={event => {
        if (event.detail > 0) event.currentTarget.blur();
        void useMediaStore.getState().openCompositionTab(binding.nestedCompositionId!);
      }}>{t('Open composition')}</button></ResolveInspectorRow>
    </ResolveInspectorSection>}
    {clip && <CompositionClipTiming key={clip.id} clip={clip} />}
    {track && <ResolveInspectorSection title={t('Track')}>
      <ResolveInspectorRow label={t('Type')}>{TRACK_TYPE_LABELS[track.type]}</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Locked')}>{track.locked ? t('Yes') : t('No')}</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Muted')}>{track.muted ? t('Yes') : t('No')}</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Solo')}>{track.solo ? t('Yes') : t('No')}</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Visible')}>{track.visible === false ? t('No') : t('Yes')}</ResolveInspectorRow>
    </ResolveInspectorSection>}
    {transition && node && <ResolveInspectorSection title={t('Transition')}>
      <ResolveInspectorRow label={t('Type')}>{transitionName(transition.type)}</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Duration')}>{transition.duration.toFixed(3)} s</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Offset')}>{(transition.offset ?? 0).toFixed(3)} s</ResolveInspectorRow>
      <ResolveInspectorRow label={t('Body')}><button type="button" className="node-workspace-toolbar-button" onClick={() => onOpen(node)}>{t('Open body')}</button></ResolveInspectorRow>
    </ResolveInspectorSection>}
    {(binding?.kind === 'composition-rule' || binding?.kind === 'composition-beat-source') && <BeatRuleInspector ruleId={binding.ruleId} />}
    {clipIds.length > 1 && <CreateBeatRuleControl clipIds={clipIds} />}
    {!clip && !track && !transition && node?.description && <p className="node-composition-hint">{nodeText(node.description)}</p>}
  </aside>;
}

function CompositionClipParent({ clip, parentClipId, parentCompositionId }: {
  clip: TimelineClip; parentClipId: string; parentCompositionId: string;
}) {
  const composition = useMediaStore(state => state.compositions.find(comp => comp.id === parentCompositionId));
  const mediaName = useMediaStore(state => clip.isComposition
    ? state.compositions.find(comp => comp.id === clip.compositionId)?.name
    : state.files.find(file => file.id === (clip.mediaFileId || clip.source?.mediaFileId))?.name);
  // The inactive composition's durable timeline is sufficient; never load it to display a name.
  const parent = composition?.timelineData?.clips.find(candidate => candidate.id === parentClipId);
  const [warning, setWarning] = useState('');
  const [pending, setPending] = useState(false);
  const navigate = async () => {
    setWarning(''); setPending(true);
    try { await goToCompositionParentClip(parentCompositionId, parentClipId); }
    catch (error) { setWarning(error instanceof Error ? error.message : String(error)); }
    finally { setPending(false); }
  };
  return <ResolveInspectorSection title={t('Parent')}>
    <ResolveInspectorRow label={t('Clip')}>{parent?.name ?? t('Missing parent clip')}</ResolveInspectorRow>
    <ResolveInspectorRow label={t('Composition')}>{composition?.name ?? t('Missing composition')}</ResolveInspectorRow>
    <ResolveInspectorRow label={t('Shared media')}>{mediaName ?? t('Media unavailable')}</ResolveInspectorRow>
    <ResolveInspectorRow label={t('Navigate')}>
      <button type="button" className="node-workspace-toolbar-button node-composition-navigation-link"
        disabled={pending || !composition || !parent} onClick={event => {
          if (event.detail > 0) event.currentTarget.blur();
          void navigate();
        }}>{t('Go to parent clip')}</button>
    </ResolveInspectorRow>
    {warning && <p className="node-composition-hint" role="status">{warning}</p>}
  </ResolveInspectorSection>;
}

/** Slice, Speed and Place of a clip lane; shared by the composition and the lane's Slice node. */
export function CompositionClipTiming({ clip }: { clip: TimelineClip }) {
  const tracks = useTimelineStore(state => state.tracks);
  const exporting = useTimelineStore(state => state.isExporting);
  const rules = useTimelineStore(state => state.compositionGraph?.rules);
  const mediaDuration = useMediaStore(state => state.files.find(file => file.id === (clip.source?.mediaFileId ?? clip.mediaFileId))?.duration
    ?? state.compositions.find(comp => comp.id === clip.compositionId)?.duration);
  const [warning, setWarning] = useState('');
  const track = tracks.find(candidate => candidate.id === clip.trackId);
  const mapped = !!clip.transitionSourceMap;
  const frozen = clip.timeRemap?.kind === 'freeze';
  const looped = clip.timeRemap?.kind === 'loop';
  const warped = clip.timeRemap?.kind === 'warp';
  const disabled = exporting || !!track?.locked || mapped;
  const rule = Object.values(rules ?? {}).find(candidate => candidate.operator === 'beat-distribute' && candidate.schemaVersion === 1
    && Array.isArray(candidate.members) && candidate.members.some(member => member.clipId === clip.id)) as BeatDistributeRule | undefined;
  const correction = rule?.members.find(member => member.clipId === clip.id)?.correction;
  const sourceEnd = Math.max(clip.outPoint, mediaDuration ?? clip.source?.naturalDuration ?? clip.outPoint);
  const run = (edit: () => string) => {
    try { setWarning(edit()); } catch (error) { setWarning(error instanceof Error ? error.message : String(error)); }
  };
  // Re-read the clip for every event: linked edits and history may replace it during a gesture.
  const trim = (side: 'inPoint' | 'outPoint', value: number) => run(() => {
    const current = useTimelineStore.getState().clips.find(candidate => candidate.id === clip.id);
    if (!current) return t('Clip is no longer available.');
    return applyCompositionTimeEdit({ id: crypto.randomUUID(), type: 'trim-clip', clipId: clip.id,
      inPoint: side === 'inPoint' ? value : current.inPoint, outPoint: side === 'outPoint' ? value : current.outPoint,
      includeLinked: true });
  });
  return <>
    {mapped && <p className="node-composition-hint">{t('Mapped transition timing is read-only. Edit the parent clip or transition duration/offset.')}</p>}
    {(exporting || track?.locked) && <p className="node-composition-hint" role="status">{exporting ? t('The timeline is locked during export.') : t('This track is locked.')}</p>}
    <ResolveInspectorSection title={t('Slice')}>
      <ResolveInspectorNumberRow label={t('In')} suffix="s" value={clip.inPoint} defaultValue={0} min={0} max={Math.max(0, clip.outPoint - 0.04)}
        hardMin={0} hardMax={Math.max(0, clip.outPoint - 0.04)} step={0.01} disabled={disabled} onChange={value => trim('inPoint', value)} />
      <ResolveInspectorNumberRow label={t('Out')} suffix="s" value={clip.outPoint} defaultValue={sourceEnd} min={clip.inPoint + 0.04} max={sourceEnd}
        hardMin={clip.inPoint + 0.04} hardMax={sourceEnd} step={0.01} disabled={disabled} onChange={value => trim('outPoint', value)} />
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Speed')}>
      <ResolveInspectorRow label={t('Freeze')} disabled={disabled} title={t('Hold one source frame. Frozen audio is silent.')}>
        <ResolveInspectorIconButton ariaLabel={frozen ? t('Unfreeze clip') : t('Freeze frame at playhead')} active={frozen} disabled={disabled}
          onClick={() => run(() => {
            const state = useTimelineStore.getState();
            const done = frozen ? state.setClipTimeRemap(clip.id, null) : state.freezeClipAtPlayhead(clip.id);
            return done ? '' : t('Freeze is unavailable for this clip at the playhead (locked, exporting or outside the clip).');
          })}>❚❚</ResolveInspectorIconButton>
      </ResolveInspectorRow>
      <ResolveInspectorRow label={t('Loop')} disabled={disabled || frozen} title={t('Repeat the trimmed source window; the clip can be extended beyond it.')}>
        <ResolveInspectorIconButton ariaLabel={looped ? t('Stop looping clip') : t('Loop clip')} active={looped} disabled={disabled || frozen}
          onClick={() => run(() => useTimelineStore.getState().setClipTimeRemap(clip.id, looped ? null : { kind: 'loop' })
            ? '' : t('Loop is unavailable for this clip (locked or exporting).'))}>↻</ResolveInspectorIconButton>
      </ResolveInspectorRow>
      <ResolveInspectorRow label={t('Warp')} disabled={disabled} title={t('Piecewise time remap; edit its points in Properties › Speed Change.')}>
        <ResolveInspectorIconButton ariaLabel={warped ? t('Remove warp') : t('Warp clip')} active={warped} disabled={disabled}
          onClick={() => run(() => useTimelineStore.getState().toggleClipWarp(clip.id)
            ? '' : t('Warp is unavailable for this clip (locked, exporting or too complex to convert).'))}>⤳</ResolveInspectorIconButton>
      </ResolveInspectorRow>
      {warped && clip.timeRemap?.kind === 'warp' && <p className="node-composition-hint">{plural(clip.timeRemap.points.length, 'Warp: {count} points. Edit them in Properties › Speed Change.', 'Warp: {count} points. Edit them in Properties › Speed Change.')}</p>}
      {clip.timeRemap?.kind === 'freeze' && <ResolveInspectorNumberRow label={t('Frozen source')} suffix="s" value={clip.timeRemap.sourceTime}
        defaultValue={clip.inPoint} min={0} max={sourceEnd} hardMin={0} hardMax={sourceEnd} step={0.001} disabled={disabled}
        onChange={sourceTime => run(() => useTimelineStore.getState().setClipTimeRemap(clip.id, { kind: 'freeze', sourceTime })
          ? '' : t('The frozen source time could not be changed.'))} />}
      {(frozen || warped) && <p className="node-composition-hint">{frozen ? t('Speed and reverse are kept but have no effect while the clip is frozen.') : t('Speed and reverse are kept but have no effect while the clip is warped.')}</p>}
      <ResolveInspectorNumberRow label={t('Speed')} suffix="×" value={clip.speed ?? 1} defaultValue={1} min={-10} max={10} hardMin={-10} hardMax={10}
        step={0.1} disabled={disabled || frozen || warped} onChange={value => run(() => changeCompositionClipSpeed(clip.id, value))} />
      <ResolveInspectorRow label={t('Reverse')} disabled={disabled || frozen || warped}>
        <ResolveInspectorIconButton ariaLabel={t('Reverse clip')} active={clip.reversed === true} disabled={disabled || frozen || warped}
          onClick={() => run(() => changeCompositionClipSpeed(clip.id))}>↶</ResolveInspectorIconButton>
      </ResolveInspectorRow>
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Place')}>
      {rule && <p className="node-composition-hint">{correction && (correction.startOffset !== undefined || correction.trackId)
        ? t('Rule: {name} · Correction', { name: rule.label }) : t('Rule: {name}', { name: rule.label })}</p>}
      <ResolveInspectorNumberRow label={t('Start')} suffix="s" value={clip.startTime} defaultValue={0} min={0} max={Math.max(60, clip.startTime + clip.duration)}
        numberMax={Infinity} hardMin={0} step={0.01} disabled={disabled} onChange={value => run(() => moveCompositionClip(clip.id, value))} />
      <ResolveInspectorRow label={t('Track')} disabled={disabled}>
        <InspectorSelect ariaLabel={t('Clip track')} value={clip.trackId} disabled={disabled}
          options={tracks.filter(candidate => candidate.type === track?.type).map(candidate => ({ value: candidate.id, label: candidate.name }))}
          onChange={trackId => run(() => {
            const current = useTimelineStore.getState().clips.find(candidate => candidate.id === clip.id);
            return current ? moveCompositionClip(clip.id, current.startTime, trackId) : t('Clip is no longer available.');
          })} />
      </ResolveInspectorRow>
    </ResolveInspectorSection>
    {warning && <p className="node-composition-hint" role="status">{warning}</p>}
  </>;
}
