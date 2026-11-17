import type { Keyframe } from '../../../types/keyframes';
import type { KeyframeActions } from '../storeTypes/utilityActionTypes';
import type { SliceCreator } from '../storeTypes/timelineStoreTypes';
import { renderHostPort } from '../../../services/render/renderHostPort';
import { isHoldEasing, normalizeEasingType } from '../../../utils/easing';
import { isClipOnLockedTrack } from './keyframeClipLookup';
import { normalizeTimelinePropertyValue } from './keyframePropertyValue';
import { Logger } from '../../../services/logger';

const log = Logger.create('KeyframeBulk');

/**
 * Replaces keyframes of many clips in one store update (one render, one saved step). Setting a
 * tracked mask with addKeyframe meant one update, one timeline redraw and one save per keyframe:
 * 1,500 keyframes froze the editor for minutes (2026-11-17).
 */
export const createKeyframeBulkActions: SliceCreator<Pick<KeyframeActions, 'replaceClipKeyframes'>> = (set, get) => ({
  replaceClipKeyframes: (changes) => {
    const { clips, tracks, clipKeyframes, invalidateCache } = get();
    const next = new Map(clipKeyframes);
    let written = 0;
    const skipped: string[] = [];
    for (const change of changes) {
      const clip = clips.find(candidate => candidate.id === change.clipId);
      if (!clip || isClipOnLockedTrack(clips, tracks, change.clipId)) { skipped.push(change.clipId); continue; }
      const replaced = (key: Keyframe) => change.replacePrefixes.some(prefix => key.property.startsWith(prefix));
      const kept = (next.get(change.clipId) ?? []).filter(key => !replaced(key));
      const added: Keyframe[] = change.keyframes.map((key, index) => ({
        id: `kf_${Date.now()}_${written + index}_${Math.random().toString(36).slice(2, 7)}`,
        clipId: change.clipId,
        time: Math.max(0, Math.min(clip.duration, key.time)),
        property: key.property,
        value: normalizeTimelinePropertyValue(key.property, key.value),
        easing: normalizeEasingType(key.easing, 'linear'),
        hold: isHoldEasing(key.easing) || undefined,
      }));
      written += added.length;
      const merged = [...kept, ...added].toSorted((a, b) => a.time - b.time);
      if (merged.length) next.set(change.clipId, merged); else next.delete(change.clipId);
    }
    if (skipped.length) log.warn('Keyframes not replaced on missing or locked clips', { clips: skipped });
    set({ clipKeyframes: next });
    invalidateCache();
    renderHostPort.requestNewFrameRender();
    return { written, skipped };
  },
});
