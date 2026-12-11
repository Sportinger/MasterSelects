import { readTimelineRuntimeState } from '../../../../services/timeline/timelineRuntimeCoordinator';
import { useState } from 'react';
import type { Keyframe } from '../../../../types/keyframes';
import type { TimelineClip } from '../../../../types/timeline';
import type { NodeGraphNode } from '../../../../types/nodeGraph';
import { useTimelineStore } from '../../../../stores/timeline';
import { useLandmarkTrackingStore } from '../../../../stores/landmarkTrackingStore';
import { startBatch, endBatch } from '../../../../stores/historyStore';
import { bakeFaceStabilization } from '../../../../services/landmarkTracking/bakeFaceStabilization';
import { usePreciseFaceTrack } from '../../../../services/landmarkTracking/usePreciseFaceTrack';
import { isStabilizationKey, isStabilizationProperty, stabilizationStatus } from '../../../../services/landmarkTracking/stabilizationProvenance';
import { requestNodeAnimation } from '../../../../services/nodeGraph/nodeWorkspaceNavigation';
import { STABILIZATION_CURVES_NODE } from '../../../../services/nodeGraph/stabilizationGraphProjection';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import { ResolveInspectorRow, ResolveInspectorSection } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../../properties/resolveInspector/ResolveInspectorNumberRow';
import { t } from '../../../../i18n';
import { stabilizationStatusText } from '../canvas/canvasGeometry';

const EMPTY: Keyframe[] = [];

export function StabilizationNodeInspector({ clip, node, onOpenProperties }: {
  clip: TimelineClip; node: NodeGraphNode; onOpenProperties: () => void;
}) {
  const bake = clip.nodeGraph?.stabilization?.bake;
  const tracking = usePreciseFaceTrack(clip.id);
  const keys = useTimelineStore(state => state.clipKeyframes.get(clip.id) ?? EMPTY);
  const locked = useTimelineStore(state => state.isExporting || Boolean(state.tracks.find(track => track.id === clip.trackId)?.locked));
  const [target, setTarget] = useState<'face' | 'lips' | ''>(bake?.target ?? '');
  const [lockCenter, setLockCenter] = useState(bake?.lockCenter ?? true);
  const defaultSmoothing = useLandmarkTrackingStore(state => state.faceSmoothing);
  const [smoothing, setSmoothing] = useState(bake?.smoothing ?? defaultSmoothing);
  const [message, setMessage] = useState('');
  const curveCount = keys.filter(key => isStabilizationProperty(key.property)).length;
  const status = stabilizationStatus(clip, keys, tracking.createdAt);
  const unsupported = clip.is3D || clip.parentClipId || clip.sourceRect || clip.transform.rotation.x || clip.transform.rotation.y;
  const reason = locked ? t('The clip is locked or exporting.')
    : !tracking.ready ? t('Tracking data is unavailable. Restore or run precise face tracking to bake again.')
    : unsupported ? t('Rebaking requires an unparented 2D clip without crop or X/Y rotation.')
    : !target ? t('Choose Face or Lips for the next bake.') : '';
  const safely = (action: () => void) => {
    try { action(); setMessage(''); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };
  return <div className="operator-parameters" onPointerUp={event => {
    if (event.target instanceof Element) event.target.closest<HTMLButtonElement>('button')?.blur();
  }}>
    <ResolveInspectorSection title={t('Stabilization')} indicator="none">
      <ResolveInspectorRow label={t('Status')}><span>{stabilizationStatusText(status)}</span></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Tracking')}><span>{tracking.ready ? t('Landmarks available') : t('Unavailable')}</span></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Target clip')}><span>{clip.name}</span></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Keyframes')}><span>{t('{count} · Position X/Y, Rotation Z', { count: curveCount })}</span></ResolveInspectorRow>
      <p className="keyframe-node-hint">{t('Landmarks → stabilization → saved transform curves → clip. Playback reads the saved curves. Bake again after changing tracking or settings.')}</p>
      {!bake && <p className="keyframe-node-hint">{t('This older bake did not record its target or settings. Its original keyframes are preserved.')}</p>}
      {bake && <>
        <ResolveInspectorRow label={t('Last target')}><span>{bake.target === 'face' ? t('Face') : t('Lips')}</span></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Last bake')}><span>{new Date(bake.bakedAt).toLocaleString()}</span></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Samples')}><span>{t('{detected} detected / {total}', { detected: bake.detectedSamples, total: bake.sampleCount })}</span></ResolveInspectorRow>
      </>}
      <button type="button" className="node-workspace-secondary-action" disabled={!curveCount}
        onClick={() => requestNodeAnimation(clip.id, node.animation?.channels.length ? node.id : STABILIZATION_CURVES_NODE)}>{t('Edit transform curves')}</button>
      <button type="button" className="node-workspace-secondary-action" onClick={onOpenProperties}>{t('Open clip properties')}</button>
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Apply baked stabilization')} enabled={clip.videoInspectorSections?.stabilization !== false}
      onEnabledChange={locked || !keys.some(isStabilizationKey) ? undefined : enabled => safely(() => {
        const state = readTimelineRuntimeState(useTimelineStore);
        const current = state.clips.find(candidate => candidate.id === clip.id);
        if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(t('The clip is locked or exporting.'));
        const batch = startBatch('Toggle baked stabilization');
        try { state.updateClip(clip.id, { videoInspectorSections: { ...current.videoInspectorSections, stabilization: enabled } }); }
        finally { if (batch.opened) endBatch(); }
      })}>
      <p className="keyframe-node-hint">{t('Bypass keeps the baked keys, manual transforms and zoom.')}</p>
    </ResolveInspectorSection>
    {node.binding?.kind === 'clip-stabilization' && node.binding.stage === 'solve' && <ResolveInspectorSection title={t('Next bake')} indicator="none">
      <ResolveInspectorRow label={t('Target')}><InspectorSelect ariaLabel={t('Stabilization target')} value={target} disabled={locked}
        options={[{ value: '', label: t('Choose target…') }, { value: 'face', label: t('Face') }, { value: 'lips', label: t('Lips') }]}
        onChange={value => setTarget(value as 'face' | 'lips' | '')} /></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Center')}><InspectorSelect ariaLabel={t('Stabilization center')} value={lockCenter ? 'lock' : 'keep'} disabled={locked}
        options={[{ value: 'lock', label: t('Lock to image center') }, { value: 'keep', label: t('Keep tracked position') }]}
        onChange={value => setLockCenter(value === 'lock')} /></ResolveInspectorRow>
      <ResolveInspectorNumberRow label={t('Smoothing')} ariaLabel={t('Stabilization smoothing')} value={smoothing} defaultValue={0}
        min={0} max={1} hardMin={0} hardMax={1} step={0.01} disabled={locked} onChange={setSmoothing} />
      <p className="keyframe-node-hint">{t('Bake replaces the clip’s Position X/Y and Rotation Z keys. Undo restores the previous curves and bake settings.')}</p>
      <button type="button" className="node-workspace-primary-action" disabled={!!reason} title={reason || t('Recalculate the saved transform curves')}
        onClick={() => safely(() => { if (target) bakeFaceStabilization(clip.id, target, lockCenter, smoothing); })}>{t('Bake stabilization')}</button>
      {reason && <p className="keyframe-node-hint">{reason}</p>}
    </ResolveInspectorSection>}
    {message && <p className="keyframe-node-hint" role="alert">{message}</p>}
  </div>;
}
