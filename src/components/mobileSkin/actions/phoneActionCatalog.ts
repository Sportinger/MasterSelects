// One catalog drives the root toolbar, the clip toolbar and every "not yet" explanation.
// Actions of later milestones stay visible and resolve to an unavailable state with a reason.
import {
  isMilestoneShipped,
  PHONE_FULL_EDITOR_HINT,
  type PhoneActionAvailability,
  type PhoneActionContext,
  type PhoneActionDefinition,
  type PhoneIconName,
  type PhoneActionResult,
  type PhoneMilestone,
  type PhoneSheetId,
  type PhoneToolbarScope,
} from '../contracts';
import { useTimelineStore } from '../../../stores/timeline';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { getSelectedPhoneTextClip } from '../text/usePhoneTitleCommands';
import { splitSelectedAtPlayhead } from './phoneCutActions';
import { resolvePhoneRegionTarget } from '../audioRegions/phoneAudioRegionModel';
import { findSelectedPhoneScoreClip } from '../audioRegions/phoneScoreModel';
import {
  deleteSelectedClips,
  duplicateSelectedClips,
  rippleDeleteSelectedClips,
} from './phoneClipEditActions';
import { t } from '../../../i18n';

function pending(label: string, milestone: PhoneMilestone): string {
  return t('{label} arrives with milestone {milestone} of the phone editor. {hint}', { label, milestone, hint: t(PHONE_FULL_EDITOR_HINT) });
}

interface ClipSpan {
  id: string;
  startTime: number;
  duration: number;
}

/** Epsilon in seconds: the playhead must be clearly inside the clip, not on an edge. */
const SPLIT_EDGE_EPSILON = 1e-4;

/** Pure rule behind the Split button; exported for tests. */
export function resolveSplitAvailability(
  context: PhoneActionContext,
  clips: readonly ClipSpan[],
): PhoneActionAvailability {
  if (!context.projectOpen) return { kind: 'unavailable', reason: t('Open a project before splitting.') };
  if (!context.engineReady) return { kind: 'unavailable', reason: t('The preview engine is still starting.') };
  if (context.selectedClipIds.length === 0) {
    return { kind: 'unavailable', reason: t('Select a clip first, then split it at the playhead.') };
  }
  const selected = new Set(context.selectedClipIds);
  const time = context.playheadTime;
  const inside = clips.some(
    (clip) =>
      selected.has(clip.id) &&
      time > clip.startTime + SPLIT_EDGE_EPSILON &&
      time < clip.startTime + clip.duration - SPLIT_EDGE_EPSILON,
  );
  if (!inside) {
    return { kind: 'unavailable', reason: t('Move the playhead inside the selected clip to split it.') };
  }
  return { kind: 'available' };
}

function openPhoneSheet(sheetId: PhoneSheetId): PhoneActionResult {
  usePhoneUiStore.getState().openSheet(sheetId);
  return { ok: true };
}

function def(
  id: string,
  label: string,
  icon: PhoneIconName,
  scope: PhoneToolbarScope,
  milestone: PhoneMilestone,
  extra: Partial<PhoneActionDefinition> = {},
): PhoneActionDefinition {
  return { id, label, icon, scope, milestone, pendingReason: pending(label, milestone), ...extra };
}

export const PHONE_ACTIONS: readonly PhoneActionDefinition[] = [
  // Root scope: nothing selected.
  def('edit', t('Edit'), 'trim', 'root', 'M1', {
    run: () => ({ ok: true, message: t('Tap a clip to edit it') }),
  }),
  def('audio', t('Audio'), 'audio', 'root', 'M2', { run: () => openPhoneSheet('audio') }),
  def('text', t('Text'), 'text', 'root', 'M1', {
    run: () => openPhoneSheet('title'),
  }),
  def('effects-root', t('Effects'), 'effects', 'root', 'M2', { run: () => openPhoneSheet('effects') }),
  def('overlay', t('Overlay'), 'overlay', 'root', 'M2', { run: () => openPhoneSheet('overlay') }),
  def('captions', t('Captions'), 'captions', 'root', 'M3', { run: () => openPhoneSheet('captions') }),
  def('filters-root', t('Filters'), 'filters', 'root', 'M2', { run: () => openPhoneSheet('filters') }),
  def('adjust-root', t('Adjust'), 'adjust', 'root', 'M2', { run: () => openPhoneSheet('adjust') }),
  def('format', t('Format'), 'format', 'root', 'M2', { run: () => openPhoneSheet('format') }),
  // Beta ahead of M5: the desktop chat in a sheet (owner decision pending, PLAN.md section 11).
  def('assistant', t('Assistant'), 'assistant', 'root', 'M1', {
    run: () => openPhoneSheet('assistant'),
  }),
  def('media', t('Media'), 'media', 'root', 'M1', {
    run: () => openPhoneSheet('media'),
  }),
  def('tracks', t('Tracks'), 'reorder', 'root', 'M3', { run: () => openPhoneSheet('tracks') }),
  def('markers', t('Markers'), 'keyframe', 'root', 'M3', { run: () => openPhoneSheet('markers') }),
  def('library', t('Library'), 'media', 'root', 'M3', { run: () => openPhoneSheet('library') }),
  def('editors', t('Editors'), 'nodes', 'root', 'M4', { run: () => openPhoneSheet('editors') }),
  def('timeline-tools', t('Timeline'), 'reorder', 'root', 'M4', { run: () => openPhoneSheet('timelineTools') }),
  def('all-tools', t('All tools'), 'more', 'root', 'M3', { run: () => openPhoneSheet('allTools') }),
  // G1: snapping, range, tempo, metronome and view options of the timeline.

  // Clip scope: at least one clip selected.
  def('split', t('Split'), 'split', 'clip', 'M0', {
    availability: (context) => resolveSplitAvailability(context, useTimelineStore.getState().clips),
    run: () => splitSelectedAtPlayhead(),
  }),
  def('delete', t('Delete'), 'delete', 'clip', 'M1', { run: () => deleteSelectedClips() }),
  def('ripple-delete', t('Delete & close gap'), 'delete', 'clip', 'M1', { run: () => rippleDeleteSelectedClips() }),
  def('duplicate', t('Duplicate'), 'duplicate', 'clip', 'M1', { run: () => duplicateSelectedClips() }),
  def('edit-text', t('Edit text'), 'text', 'clip', 'M2', {
    availability: () => (getSelectedPhoneTextClip()
      ? { kind: 'available' }
      : { kind: 'unavailable', reason: t('Select a title (a text clip on an unlocked track) to edit its text and style.') }),
    run: () => openPhoneSheet('title'),
  }),
  def('speed', t('Speed'), 'speed', 'clip', 'M2', { run: () => openPhoneSheet('speed') }),
  def('volume', t('Volume'), 'volume', 'clip', 'M2', { run: () => openPhoneSheet('volume') }),
  def('animation', t('Animation'), 'animation', 'clip', 'M2', { run: () => openPhoneSheet('animation') }),
  def('effects', t('Effects'), 'effects', 'clip', 'M2', { run: () => openPhoneSheet('effects') }),
  def('filters', t('Filters'), 'filters', 'clip', 'M2', { run: () => openPhoneSheet('filters') }),
  def('adjust', t('Adjust'), 'adjust', 'clip', 'M2', { run: () => openPhoneSheet('adjust') }),
  def('mask', t('Mask'), 'mask', 'clip', 'M2', { run: () => openPhoneSheet('mask') }),
  def('crop', t('Crop'), 'crop', 'clip', 'M2', { run: () => openPhoneSheet('crop') }),
  def('transition', t('Transition'), 'transition', 'clip', 'M2', { run: () => openPhoneSheet('transition') }),
  def('keyframe', t('Keyframe'), 'keyframe', 'clip', 'M2', { run: () => openPhoneSheet('keyframe') }),
  def('replace', t('Replace'), 'replace', 'clip', 'M3', { run: () => openPhoneSheet('replace') }),
  def('edits', t('Trim modes'), 'trim', 'clip', 'M3', { run: () => openPhoneSheet('edits') }),
  def('audio-fx', t('Audio effects'), 'audio', 'clip', 'M3', { run: () => openPhoneSheet('audioFx') }),
  def('properties', t('All settings'), 'more', 'clip', 'M3', {
    run: () => {
      usePhoneUiStore.getState().openPanelSheet('clip-properties', t('Properties'));
      return { ok: true };
    },
  }),
  def('reorder', t('Reorder'), 'reorder', 'clip', 'M1', {
    run: () => ({ ok: true, message: t('Long-press a clip and drag it') }),
  }),
  // G2: copy effects, colour and animation between clips; style several titles at once.
  def('clipboard', t('Copy & paste'), 'duplicate', 'clip', 'M3', { run: () => openPhoneSheet('clipboard') }),
  def('style-titles', t('Style titles'), 'text', 'clip', 'M3', {
    availability: () => (getSelectedPhoneTextClip()
      ? { kind: 'available' }
      : { kind: 'unavailable', reason: t('Select a title (a text clip on an unlocked track) to style it together with other titles.') }),
    run: () => openPhoneSheet('textMulti'),
  }),
  // G4: sound range editor (audio clips, or the linked sound of a video) and score notation.
  def('sound-range', t('Sound range'), 'audio', 'clip', 'M4', {
    availability: (context) => {
      const state = useTimelineStore.getState();
      const target = resolvePhoneRegionTarget(state.clips, state.tracks, context.selectedClipIds);
      return target.kind === 'ready' ? { kind: 'available' } : { kind: 'unavailable', reason: target.reason };
    },
    run: () => openPhoneSheet('audioRegion'),
  }),
  def('notation', t('Notation'), 'keyframe', 'clip', 'M4', {
    availability: (context) => (findSelectedPhoneScoreClip(useTimelineStore.getState().clips, context.selectedClipIds)
      ? { kind: 'available' }
      : { kind: 'unavailable', reason: t('Select a score clip to write notes. Add a score track and clip in the Audio sheet: More audio tools, Notation.') }),
    run: () => openPhoneSheet('score'),
  }),
  // G1: clip name, source colour and parenting; video bake regions.
  def('clip-details', t('Details'), 'more', 'clip', 'M4', { run: () => openPhoneSheet('clipDetails') }),
  def('bake', t('Bake'), 'speed', 'clip', 'M4', { run: () => openPhoneSheet('bake') }),
];

export function getPhoneActionsForScope(scope: PhoneToolbarScope): readonly PhoneActionDefinition[] {
  return PHONE_ACTIONS.filter((action) => action.scope === scope);
}

export function resolvePhoneActionState(
  action: PhoneActionDefinition,
  context: PhoneActionContext,
  shipped?: PhoneMilestone,
): PhoneActionAvailability {
  if (!isMilestoneShipped(action.milestone, shipped)) {
    return {
      kind: 'unavailable',
      reason: action.pendingReason ?? pending(action.label, action.milestone),
    };
  }
  return action.availability ? action.availability(context) : { kind: 'available' };
}
