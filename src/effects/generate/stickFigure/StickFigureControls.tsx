import { useState } from 'react';
import type { EffectControlProps } from '../../types';
import type { AnimatableProperty, EasingType } from '../../../types';
import { InspectorSelect } from '../../../components/inspector/InspectorSelect';
import { ResolveInspectorRow, ResolveInspectorSection } from '../../../components/panels/properties/resolveInspector/ResolveInspectorPrimitives';
import { useTimelineStore } from '../../../stores/timeline';
import { endBatch, startBatch } from '../../../stores/historyStore';
import {
  getSkeletonPosePreset,
  SKELETON_ANGLE_KEYS,
  SKELETON_POSE_PRESETS,
  type SkeletonAngleKey,
} from '../../../services/rig/skeletonRig';
import { deleteSkeletonPose, listSkeletonPoses, saveSkeletonPose } from '../../../services/rig/skeletonPoseLibrary';
import { driveStickFigureWithGait } from '../../../services/rig/stickFigureActions';
import { StickFigureActionLane } from './StickFigureActionLane';
import { STICK_FIGURE_PARAMS } from './params';
import { msg, t, tx } from '../../../i18n';

const EASINGS: ReadonlyArray<{ value: EasingType; label: string }> = [
  { value: 'ease-in-out', label: t('Ease in-out') }, { value: 'linear', label: t('Linear') },
  { value: 'ease-in', label: t('Ease in') }, { value: 'ease-out', label: t('Ease out') },
];
const GAITS = [{ id: 'walk', label: t('Walk') }, { id: 'run', label: tx('gait', 'Run') }, { id: 'idle', label: tx('gait', 'Idle') }] as const;

/** Pose library, one-click gait wiring and the action lane below the generic Stick Figure parameters
 * (Color is the Style group's colour row). */
export default function StickFigureControls({ params, clipId = '', effectInstanceId = '' }: EffectControlProps) {
  const [library, setLibrary] = useState(listSkeletonPoses);
  const [poseId, setPoseId] = useState('stand');
  const [easing, setEasing] = useState<EasingType>('ease-in-out');
  const [poseName, setPoseName] = useState('');
  const [message, setMessage] = useState('');
  const ready = Boolean(clipId && effectInstanceId);
  const path = (key: string) => `effect.${effectInstanceId}.${key}` as AnimatableProperty;

  const poseOf = (id: string): Record<SkeletonAngleKey, number> | undefined =>
    getSkeletonPosePreset(id)?.pose ?? library.find(item => item.id === id)?.pose;
  const run = (label: string, action: () => void) => {
    const batch = startBatch(label);
    try { action(); setMessage(''); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { if (batch.opened) endBatch(); }
  };
  /** The pose that renders at the playhead: keyframes and node sources included. */
  const currentPose = (): Record<SkeletonAngleKey, number> => {
    const state = useTimelineStore.getState();
    const clip = state.clips.find(item => item.id === clipId);
    const localTime = clip ? Math.max(0, Math.min(clip.duration, state.playheadPosition - clip.startTime)) : 0;
    const effect = clip ? state.getInterpolatedEffects(clipId, localTime).find(item => item.id === effectInstanceId) : undefined;
    const values = effect?.params ?? params;
    // A joint the figure does not store renders the rig's rest pose (legacyDefault).
    const rest = (key: SkeletonAngleKey) => STICK_FIGURE_PARAMS[key].legacyDefault ?? STICK_FIGURE_PARAMS[key].default;
    return Object.fromEntries(SKELETON_ANGLE_KEYS.map(key => [key, Number(values[key] ?? rest(key))])) as Record<SkeletonAngleKey, number>;
  };
  const applyPose = (keyed: boolean) => {
    const pose = poseOf(poseId);
    if (!pose || !ready) return;
    const state = useTimelineStore.getState();
    run(keyed ? msg('Key pose') : msg('Apply pose'), () => SKELETON_ANGLE_KEYS.forEach(key => {
      if (keyed) state.addKeyframe(clipId, path(key), pose[key], undefined, easing);
      else state.setPropertyValue(clipId, path(key), pose[key]);
    }));
  };

  return (
    <>
      <ResolveInspectorSection title={t('Pose library')} indicator="none">
        <ResolveInspectorRow label={t('Pose')}>
          <InspectorSelect
            ariaLabel={t('Stick figure pose')}
            value={poseId}
            groups={[
              { label: t('Built-in'), options: SKELETON_POSE_PRESETS.map(preset => ({ value: preset.id, label: tx('pose', preset.name) })) },
              ...(library.length ? [{ label: t('Saved'), options: library.map(item => ({ value: item.id, label: item.name })) }] : []),
            ]}
            onChange={setPoseId}
          />
        </ResolveInspectorRow>
        <ResolveInspectorRow label={t('Use')}>
          <button type="button" className="perspective-action" disabled={!ready}
            title={t('Set the pose; joints that have keys get a key at the playhead')} onClick={() => applyPose(false)}>{t('Apply')}</button>
          <button type="button" className="perspective-action" disabled={!ready}
            title={t('Key every joint at the playhead, so poses blend over time')} onClick={() => applyPose(true)}>{t('Key pose')}</button>
        </ResolveInspectorRow>
        <ResolveInspectorRow label={t('Key easing')}>
          <InspectorSelect ariaLabel={t('Pose key easing')} value={easing} options={[...EASINGS]} onChange={setEasing} />
        </ResolveInspectorRow>
        <ResolveInspectorRow label={t('Save')}>
          <input type="text" className="resolve-inspector-text-input" aria-label={t('Pose name')} placeholder={t('Pose name')} value={poseName}
            onKeyDown={event => event.stopPropagation()} onChange={event => setPoseName(event.target.value)} />
          <button type="button" className="perspective-action" disabled={!poseName.trim() || !ready}
            title={t('Save the pose shown at the playhead')}
            onClick={() => {
              try {
                const next = saveSkeletonPose(poseName, currentPose());
                setLibrary(next); setPoseId(next.at(-1)!.id); setPoseName(''); setMessage('');
              } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
            }}>{t('Save pose')}</button>
          {library.some(item => item.id === poseId) && (
            <button type="button" className="perspective-action"
              onClick={() => { setLibrary(deleteSkeletonPose(poseId)); setPoseId('stand'); }}>{t('Delete')}</button>
          )}
        </ResolveInspectorRow>
      </ResolveInspectorSection>
      <ResolveInspectorSection title={t('Motion')} indicator="none">
        <ResolveInspectorRow label={t('Gait')}>
          {GAITS.map(({ id: gait, label }) => (
            <button key={gait} type="button" className="perspective-action" disabled={!ready}
              title={t('Add a Gait Cycle node ({gait}) and connect it to every joint', { gait })}
              onClick={() => run(`Drive figure: ${gait}`, () => driveStickFigureWithGait(clipId, effectInstanceId, gait))}>
              {label}
            </button>
          ))}
        </ResolveInspectorRow>
      </ResolveInspectorSection>
      {ready && <StickFigureActionLane clipId={clipId} effectId={effectInstanceId} actionsParam={params.actions} />}
      {message && <p className="effect-info" role="status">{message}</p>}
    </>
  );
}
