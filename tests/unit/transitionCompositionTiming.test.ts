import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ensureTransitionCompositionForPair } from '../../src/services/timeline/transitionCompositionService';
import { reuseExistingTimelineData } from '../../src/services/timeline/transitionCompositionReuse';
import { evaluateTransitionMappedAnimation } from '../../src/services/compositionRender/transitionMappedAnimation';
import { Logger } from '../../src/services/logger';
import { hydrateTransitionCompositionTimeline } from '../../src/services/layerBuilder/layerBuilderTransitionComposition';
import { buildNestedLayerBase } from '../../src/services/layerBuilder/layerBuilderNestedLayers';
import type { Composition } from '../../src/stores/mediaStore';
import type { CompositionTimelineData, SerializableClip, TimelineClip } from '../../src/types/timeline';

vi.mock('../../src/services/compositionRenderer', () => ({
  compositionRenderer: { invalidateCompositionAndParents: vi.fn() },
}));

const OUTGOING_ID = 'transition-comp:transition-1:outgoing';
const INCOMING_ID = 'transition-comp:transition-1:incoming';

function serializableClip(id: string, startTime: number, position = { x: 0, y: 0, z: 0 }): SerializableClip {
  return {
    id,
    trackId: 'track-1',
    name: id,
    mediaFileId: `${id}-media`,
    startTime,
    duration: 2,
    inPoint: 0,
    outPoint: 2,
    sourceType: 'video',
    naturalDuration: 2,
    transform: {
      opacity: 1,
      blendMode: 'normal',
      position,
      scale: { x: 1, y: 1, z: 1 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    effects: [],
  };
}

function buildComposition(type: string, clips = [serializableClip('out', 0), serializableClip('in', 2)]): Composition {
  const timelineClips = clips.map((clip) => ({
    ...clip,
    file: new File([], `${clip.id}.mp4`),
    source: { type: 'video', mediaFileId: clip.mediaFileId, naturalDuration: clip.naturalDuration },
  }) as TimelineClip);
  timelineClips[0].transitionOut = { id: 'transition-1', type, duration: 1, linkedClipId: 'in' };
  timelineClips[1].transitionIn = { id: 'transition-1', type, duration: 1, linkedClipId: 'out' };
  const parent: Composition = {
    id: 'parent', name: 'Parent', type: 'composition', parentId: null, createdAt: 1,
    width: 1920, height: 1080, frameRate: 30, duration: 8, backgroundColor: '#000000',
    timelineData: { tracks: [], clips, duration: 8 },
  };
  const compositions: Composition[] = [parent];
  const id = ensureTransitionCompositionForPair({
    outgoingClipId: 'out',
    transitionId: 'transition-1',
    timelineClips,
    serializableClips: clips,
    parentComposition: parent,
    compositions,
    createComposition: (_name, settings) => {
      const composition: Composition = {
        id: 'transition-comp-1', name: 'Transition', type: 'composition', parentId: null, createdAt: 2,
        width: 1920, height: 1080, frameRate: 30, duration: settings?.duration ?? 1,
        backgroundColor: '#000000', timelineData: settings?.timelineData, transitionComp: settings?.transitionComp,
      };
      compositions.push(composition);
      return composition;
    },
    updateComposition: () => {},
    attachTransitionComposition: () => {},
  });
  const composition = compositions.find((candidate) => candidate.id === id);
  if (!composition) throw new Error('Expected a transition composition');
  return composition;
}

function clipById(timelineData: CompositionTimelineData, id: string): SerializableClip {
  const clip = timelineData.clips.find((candidate) => candidate.id === id);
  if (!clip) throw new Error(`Expected clip ${id}`);
  return clip;
}

function transformAt(clip: SerializableClip, time: number) {
  const transform = evaluateTransitionMappedAnimation(clip, clip.keyframes, time)?.transform;
  if (!transform) throw new Error(`Expected an animated transform for ${clip.id}`);
  return transform;
}

/** A composition stored with an older template revision, to run the upgrade path. */
function storedBefore(current: Composition, editClip: (clip: SerializableClip) => SerializableClip): Composition {
  return {
    ...current,
    transitionComp: { ...current.transitionComp!, templateParamsKey: JSON.stringify({ params: [], revision: [1, 0] }) },
    timelineData: { ...current.timelineData!, clips: current.timelineData!.clips.map(editClip) },
  };
}

describe('transition composition timing', () => {
  beforeAll(() => Logger.setLevel('INFO'));
  afterAll(() => Logger.setLevel('WARN'));

  it('X24: Push moves both clips by one whole frame, so half the incoming clip shows at 50 %', () => {
    const composition = buildComposition('push-left');
    const outgoing = clipById(composition.timelineData!, OUTGOING_ID);
    const incoming = clipById(composition.timelineData!, INCOMING_ID);
    // Layer positions count half frames: 2 is one frame width.
    expect(transformAt(incoming, 0).position.x).toBeCloseTo(2);
    expect(transformAt(incoming, 0.5).position.x).toBeCloseTo(1);
    expect(transformAt(incoming, 1).position.x).toBeCloseTo(0);
    expect(transformAt(outgoing, 0.5).position.x).toBeCloseTo(-1);
    expect(transformAt(outgoing, 1).position.x).toBeCloseTo(-2);
    // Slide Up and Push Down move vertically by one frame height.
    expect(transformAt(clipById(buildComposition('slide-up').timelineData!, INCOMING_ID), 0).position.y).toBeCloseTo(2);
    expect(transformAt(clipById(buildComposition('push-down').timelineData!, OUTGOING_ID), 1).position.y).toBeCloseTo(2);
  });

  it('X24: Push keeps the clip\'s own position as its resting point', () => {
    const composition = buildComposition('push-right', [
      serializableClip('out', 0, { x: 0.2, y: 0, z: 0 }),
      serializableClip('in', 2, { x: -0.3, y: 0.1, z: 0 }),
    ]);
    const incoming = clipById(composition.timelineData!, INCOMING_ID);
    expect(transformAt(incoming, 0).position.x).toBeCloseTo(-2.3);
    expect(transformAt(incoming, 1).position.x).toBeCloseTo(-0.3);
  });

  it('X24: upgrades Push keyframes stored with half-frame offsets and does not keep them as edits', () => {
    const current = buildComposition('push-left', [
      serializableClip('out', 0),
      serializableClip('in', 2, { x: 0.25, y: 0, z: 0 }),
    ]);
    const generated = { timelineData: current.timelineData!, link: { ...current.transitionComp!, materialized: true } };
    // Revision 1 added the recipe value itself: base + 1 instead of base + 2.
    const stale = storedBefore(current, (clip) => ({
      ...clip,
      keyframes: clip.keyframes?.map((keyframe) => keyframe.property === 'position.x'
        ? { ...keyframe, value: clip.transform.position.x + (keyframe.value - clip.transform.position.x) / 2 }
        : keyframe),
    }));
    expect(transformAt(clipById(stale.timelineData!, INCOMING_ID), 0).position.x).toBeCloseTo(1.25);
    Logger.clear();
    const upgraded = reuseExistingTimelineData(stale, generated, true);
    expect(transformAt(clipById(upgraded, INCOMING_ID), 0).position.x).toBeCloseTo(2.25);
    expect(transformAt(clipById(upgraded, OUTGOING_ID), 1).position.x).toBeCloseTo(-2);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(0);
  });

  it('X22: Dip to Black puts its solid below the clips, so the clips fade through black instead of black covering them', () => {
    for (const type of ['dip-to-black', 'dip-to-white', 'dip-to-color']) {
      const composition = buildComposition(type);
      const trackIds = composition.timelineData!.tracks.map((track) => track.id);
      // The first track is drawn on top.
      expect(trackIds, type).toEqual([
        'transition-comp-track:transition-1:incoming',
        'transition-comp-track:transition-1:outgoing',
        'transition-comp-track:transition-1:solid',
      ]);
      const outgoing = clipById(composition.timelineData!, OUTGOING_ID);
      const incoming = clipById(composition.timelineData!, INCOMING_ID);
      expect(transformAt(outgoing, 0.25).opacity, type).toBeCloseTo(0.5);
      expect(transformAt(incoming, 0.75).opacity, type).toBeCloseTo(0.5);
    }
    // Flash animates its solid, which flashes over both clips.
    expect(buildComposition('flash').timelineData!.tracks[0].id).toBe('transition-comp-track:transition-1:solid');
  });

  it('X22: upgrades a stored Dip composition with the solid on top and keeps the user\'s own track in its place', () => {
    const current = buildComposition('dip-to-black');
    const generated = { timelineData: current.timelineData!, link: { ...current.transitionComp!, materialized: true } };
    const [incomingTrack, outgoingTrack, solidTrack] = current.timelineData!.tracks;
    const userTrack = { ...incomingTrack, id: 'user-track', name: 'Title' };
    const stale: Composition = {
      ...storedBefore(current, (clip) => clip),
      timelineData: { ...current.timelineData!, tracks: [userTrack, solidTrack, incomingTrack, outgoingTrack] },
    };
    Logger.clear();
    const upgraded = reuseExistingTimelineData(stale, generated, true);
    expect(upgraded.tracks.map((track) => track.id)).toEqual(['user-track', incomingTrack.id, outgoingTrack.id, solidTrack.id]);
    expect(Logger.search('Upgraded a stored transition composition')).toHaveLength(1);
  });

  it('X19: Clock, pattern, Noise and Blocks transitions carry their shader mask into the rendered layer, at the right progress', () => {
    for (const type of ['clock-wipe', 'checker-wipe', 'venetian-blinds-horizontal', 'noise-dissolve', 'block-glitch']) {
      const composition = buildComposition(type);
      const { clips } = hydrateTransitionCompositionTimeline({ composition, activeTransition: {} as never });
      const incoming = clips.find((clip) => clip.id === INCOMING_ID)!;
      expect(incoming.transitionRender, type).toBeDefined();
      const progressAt = (time: number) => buildNestedLayerBase(incoming, time, { clips, timelineTime: time })
        ?.baseLayer.transitionRender?.progress;
      expect(progressAt(0), type).toBeCloseTo(0);
      expect(progressAt(0.5), type).toBeCloseTo(0.5);
      expect(progressAt(1), type).toBeCloseTo(1);
    }
  });
});
