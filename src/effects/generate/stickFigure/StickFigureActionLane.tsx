import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { InspectorSelect } from '../../../components/inspector/InspectorSelect';
import { ResolveInspectorRow, ResolveInspectorSection } from '../../../components/panels/properties/resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../../../components/panels/properties/resolveInspector/ResolveInspectorNumberRow';
import { useTimelineStore } from '../../../stores/timeline';
import { endBatch, startBatch } from '../../../stores/historyStore';
import { SIMPLE_SYNTH_PRESETS } from '../../../engine/audio/synth/simpleSynthPresets';
import { SKELETON_JOINT_LABELS, type SkeletonJoint } from '../../../services/rig/skeletonRig';
import {
  parseSkeletonActions,
  SKELETON_ACTION_IDS,
  SKELETON_ACTIONS,
  skeletonActionContact,
  type SkeletonActionId,
  type SkeletonActionInstance,
} from '../../../services/rig/skeletonActions';
import { addStickFigureAction, removeStickFigureAction, updateStickFigureAction } from '../../../services/rig/stickFigureActions';
import { addStickFigureContactSfx, syncStickFigureContactMarkers } from '../../../services/rig/stickFigureContacts';
import { describeChoreographyIssue, validateChoreography, type ChoreographyIssue } from '../../../services/rig/choreographyValidation';
import { STICK_FIGURE_EFFECT, stickFigureRef } from '../../../services/rig/stickFigureJointRuntime';
import './StickFigureControls.css';
import { formatNumber, msg, plural, t, tx } from '../../../i18n';

const TARGET_JOINTS: readonly SkeletonJoint[] = ['head', 'neck', 'pelvis', 'handL', 'handR', 'footL', 'footR'];
const SFX_PRESETS = SIMPLE_SYNTH_PRESETS.filter(preset => preset.id.startsWith('sfx-'));
/** Seconds with two decimals, as `toFixed(2)` in English. */
const seconds = (value: number) => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

/** Action clips of one figure on a mini lane spanning its clip, plus contacts and checks. */
export function StickFigureActionLane({ clipId, effectId, actionsParam }: { clipId: string; effectId: string; actionsParam: unknown }) {
  const clip = useTimelineStore(state => state.clips.find(item => item.id === clipId));
  const allClips = useTimelineStore(state => state.clips);
  const playhead = useTimelineStore(state => state.playheadPosition);
  const setPlayheadPosition = useTimelineStore(state => state.setPlayheadPosition);
  const [selectedId, setSelectedId] = useState('');
  const [newAction, setNewAction] = useState<SkeletonActionId>('punch');
  const [sfxPreset, setSfxPreset] = useState('sfx-hit');
  const [drag, setDrag] = useState<{ id: string; offset: number } | null>(null);
  const [issues, setIssues] = useState<ChoreographyIssue[] | null>(null);
  const [message, setMessage] = useState('');
  const laneRef = useRef<HTMLDivElement>(null);
  const actions = parseSkeletonActions(actionsParam);
  if (!clip) return null;
  const duration = Math.max(0.1, clip.duration);
  const clipTime = Math.max(0, Math.min(duration, playhead - clip.startTime));
  const selected = actions.find(item => item.id === selectedId);
  const run = (label: string, action: () => void) => {
    const batch = startBatch(label);
    try { action(); setMessage(''); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { if (batch.opened) endBatch(); }
  };
  const secondsPerPixel = () => duration / Math.max(1, laneRef.current?.clientWidth ?? 1);
  const targetOptions = [{ value: '', label: t('No target') }, ...allClips.flatMap(item => item.effects
    .filter(effect => effect.type === STICK_FIGURE_EFFECT && !(item.id === clipId && effect.id === effectId))
    .flatMap(effect => TARGET_JOINTS.map(joint => ({
      value: `${stickFigureRef(item.id, effect.id)}#${joint}`, label: `${item.name} / ${t(SKELETON_JOINT_LABELS[joint])}`,
    }))))];

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(id);
    setDrag({ id, offset: 0 });
    event.currentTarget.dataset.startX = String(event.clientX);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const startX = Number(event.currentTarget.dataset.startX ?? event.clientX);
    setDrag({ ...drag, offset: (event.clientX - startX) * secondsPerPixel() });
  };
  const onPointerUp = () => {
    if (!drag) return;
    const action = actions.find(item => item.id === drag.id);
    if (action && Math.abs(drag.offset) > 1e-3) {
      run(msg('Move action'), () => updateStickFigureAction(clipId, effectId, drag.id, { start: Math.round((action.start + drag.offset) * 100) / 100 }));
    }
    setDrag(null);
  };

  /** Keyboard: the arrow keys move the focused action by 0.05 s (Shift: 0.5 s), as a drag does. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, action: SkeletonActionInstance) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(action.id);
    const step = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 0.5 : 0.05);
    // Held keys repeat faster than the card re-renders: start from the stored lane, not this render's copy.
    const stored = parseSkeletonActions(useTimelineStore.getState().clips.find(item => item.id === clipId)
      ?.effects.find(item => item.id === effectId)?.params.actions).find(item => item.id === action.id) ?? action;
    run(msg('Move action'), () => updateStickFigureAction(clipId, effectId, action.id, { start: Math.max(0, Math.round((stored.start + step) * 100) / 100) }));
  };

  return (
    <ResolveInspectorSection title={t('Actions')} indicator="none">
      <div className="stick-figure-lane" ref={laneRef} aria-label={t('Action lane')} onPointerDown={() => setSelectedId('')}>
        {actions.map(action => {
          const start = action.start + (drag?.id === action.id ? drag.offset : 0);
          const contact = skeletonActionContact(action);
          return (
            <button
              type="button"
              key={action.id}
              className={`stick-figure-lane-block${action.id === selectedId ? ' is-selected' : ''}`}
              style={{ left: `${start / duration * 100}%`, width: `${action.duration / duration * 100}%` }}
              title={t('{action} · {start} s (arrow keys move it)', { action: tx('pose', SKELETON_ACTIONS[action.action].label), start: seconds(action.start) })}
              aria-pressed={action.id === selectedId}
              onPointerDown={event => onPointerDown(event, action.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onClick={() => setSelectedId(action.id)}
              onKeyDown={event => onKeyDown(event, action)}
            >
              <span>{tx('pose', SKELETON_ACTIONS[action.action].label)}</span>
              {contact !== undefined && <i className="stick-figure-lane-contact" style={{ left: `${(contact - action.start) / action.duration * 100}%` }} />}
            </button>
          );
        })}
        <i className="stick-figure-lane-playhead" style={{ left: `${clipTime / duration * 100}%` }} />
      </div>
      <ResolveInspectorRow label={t('Add')}>
        <InspectorSelect ariaLabel={t('Action to add')} value={newAction}
          options={SKELETON_ACTION_IDS.map(id => ({ value: id, label: tx('pose', SKELETON_ACTIONS[id].label) }))} onChange={setNewAction} />
        <button type="button" className="perspective-action" title={t('Add the action at the playhead')}
          onClick={() => run(msg('Add action'), () => setSelectedId(addStickFigureAction(clipId, effectId, newAction, Math.round(clipTime * 100) / 100)))}>
          {t('At playhead')}
        </button>
      </ResolveInspectorRow>
      {selected && <>
        <ResolveInspectorNumberRow label={t('Start')} suffix=" s" value={selected.start} defaultValue={0} min={0} max={duration} step={0.01}
          hardMin={0} onChange={start => run(msg('Move action'), () => updateStickFigureAction(clipId, effectId, selected.id, { start }))} />
        <ResolveInspectorNumberRow label={t('Duration')} suffix=" s" value={selected.duration} defaultValue={SKELETON_ACTIONS[selected.action].duration}
          min={0.05} max={10} step={0.01} hardMin={0.05}
          onChange={value => run(msg('Retime action'), () => updateStickFigureAction(clipId, effectId, selected.id, { duration: value }))} />
        <ResolveInspectorNumberRow label={t('Strength')} value={selected.strength ?? 1} defaultValue={1} min={0} max={2} step={0.01} hardMin={0} hardMax={2}
          onChange={strength => run(msg('Action strength'), () => updateStickFigureAction(clipId, effectId, selected.id, { strength }))} />
        {SKELETON_ACTIONS[selected.action].limb && (
          <ResolveInspectorRow label={t('Aim at')}>
            <InspectorSelect ariaLabel={t('Action target')} options={targetOptions}
              value={selected.target ? `${selected.target.figure}#${selected.target.joint}` : ''}
              onChange={value => run(msg('Aim action'), () => {
                const [figure, joint] = value.split('#');
                updateStickFigureAction(clipId, effectId, selected.id, { target: value ? { figure, joint: joint as SkeletonJoint } : null });
              })} />
          </ResolveInspectorRow>
        )}
        <ResolveInspectorRow label={t('Remove')}>
          <button type="button" className="perspective-action"
            onClick={() => run(msg('Remove action'), () => { removeStickFigureAction(clipId, effectId, selected.id); setSelectedId(''); })}>
            {t('Delete {action}', { action: tx('pose', SKELETON_ACTIONS[selected.action].label) })}
          </button>
        </ResolveInspectorRow>
      </>}
      <ResolveInspectorRow label={t('Contacts')}>
        <button type="button" className="perspective-action" title={t('One timeline marker per impact, release or landing')}
          onClick={() => run(msg('Contact markers'), () => { const ids = syncStickFigureContactMarkers(clipId, effectId); setMessage(plural(ids.length, '{count} contact marker.', '{count} contact markers.')); })}>
          {t('Markers')}
        </button>
      </ResolveInspectorRow>
      {/* Its own row, so the sound menu never reads as part of the Add row when the buttons wrap. */}
      <ResolveInspectorRow label={t('Sound')}>
        <InspectorSelect ariaLabel={t('Contact sound')} value={sfxPreset}
          options={SFX_PRESETS.map(preset => ({ value: preset.id, label: t(preset.name).replace(/^SFX /, '') }))} onChange={setSfxPreset} />
        <button type="button" className="perspective-action" title={t('A MIDI track with one sound per contact')}
          onClick={() => run(msg('Contact sounds'), () => { addStickFigureContactSfx(clipId, effectId, sfxPreset); setMessage(t('Sound track added.')); })}>
          {t('Sounds')}
        </button>
      </ResolveInspectorRow>
      <ResolveInspectorRow label={t('Check')}>
        <button type="button" className="perspective-action" title={t('Look for feet in the ground, missed hits, pops and overlaps')}
          onClick={() => { try { setIssues(validateChoreography()); setMessage(''); } catch (error) { setMessage(String(error)); } }}>
          {t('Check choreography')}
        </button>
      </ResolveInspectorRow>
      {issues && (
        <ul className="stick-figure-issues" aria-label={t('Choreography issues')}>
          {issues.length === 0 && <li>{t('No problems found.')}</li>}
          {issues.slice(0, 30).map((issue, index) => (
            <li key={index}>
              <button type="button" onClick={() => setPlayheadPosition(issue.time)}>
                {t('{seconds} s', { seconds: seconds(issue.time) })}
              </button>{' '}
              {issue.figureName}: {describeChoreographyIssue(issue)}
            </li>
          ))}
        </ul>
      )}
      {message && <p className="effect-info" role="status">{message}</p>}
    </ResolveInspectorSection>
  );
}
