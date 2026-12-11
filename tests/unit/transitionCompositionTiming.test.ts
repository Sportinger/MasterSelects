import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ensureTransitionCompositionForPair } from '../../src/services/timeline/transitionCompositionService';
import { reuseExistingTimelineData } from '../../src/services/timeline/transitionCompositionReuse';
import { evaluateTransitionMappedAnimation } from '../../src/services/compositionRender/transitionMappedAnimation';
import { Logger } from '../../src/services/logger';
import { hydrateTransitionCompositionTimeline } from '../../src/services/layerBuilder/layerBuilderTransitionComposition';
import { buildNestedLayerBase } from '../../src/services/layerBuilder/layerBuilderNestedLayers';
import { buildGenericRevealMask, buildMaskMaterializationFromRecipe, collapseMaskVertices } from '../../src/services/timeline/transitionCompositionMasks';
import { getFrameCoverage } from '../../src/services/timeline/transitionCompositionMaskGeometry';
import { getTransition } from '../../src/transitions';
import type { Composition } from '../../src/stores/mediaStore';
import type { CompositionTimelineData, SerializableClip, TimelineClip } from '../../src/types/timeline';

vi.mock('../../src/services/compositionRenderer', () => ({
  compositionRenderer: { invalidateCompositionAndParents: vi.fn() },
}));

const OUTGOING_ID = 'transition-comp:transition-1:outgoing';
const INCOMING_ID = 'transition-comp:transition-1:incoming';
const SOLID_ID = 'transition-comp:transition-1:solid';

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

function buildComposition(
  type: string,
  clips = [serializableClip('out', 0), serializableClip('in', 2)],
  /** A stored transition composition for this pair, to run the load upgrade on it. */
  stored?: Composition,
  params?: Record<string, number>,
): Composition {
  const timelineClips = clips.map((clip) => ({
    ...clip,
    file: new File([], `${clip.id}.mp4`),
    source: { type: 'video', mediaFileId: clip.mediaFileId, naturalDuration: clip.naturalDuration },
  }) as TimelineClip);
  timelineClips[0].transitionOut = { id: 'transition-1', type, duration: 1, linkedClipId: 'in', ...(params ? { params } : {}) };
  timelineClips[1].transitionIn = { id: 'transition-1', type, duration: 1, linkedClipId: 'out', ...(params ? { params } : {}) };
  const parent: Composition = {
    id: 'parent', name: 'Parent', type: 'composition', parentId: null, createdAt: 1,
    width: 1920, height: 1080, frameRate: 30, duration: 8, backgroundColor: '#000000',
    timelineData: { tracks: [], clips, duration: 8 },
  };
  const compositions: Composition[] = stored ? [parent, structuredClone(stored)] : [parent];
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
    updateComposition: (id, updates) => {
      const index = compositions.findIndex((candidate) => candidate.id === id);
      compositions[index] = { ...compositions[index], ...updates } as Composition;
    },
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

function masksAt(clip: SerializableClip, time: number) {
  const masks = evaluateTransitionMappedAnimation(clip, clip.keyframes, time)?.masks;
  if (!masks?.length) throw new Error(`Expected masks on ${clip.id}`);
  return masks;
}

/** Horizontal extent of a mask outline, after its position offset. */
function maskSpanX(mask: { vertices: { x: number }[]; position: { x: number } }): [number, number] {
  const xs = mask.vertices.map((vertex) => vertex.x + mask.position.x);
  return [Math.min(...xs), Math.max(...xs)];
}

function transformAt(clip: SerializableClip, time: number) {
  const transform = evaluateTransitionMappedAnimation(clip, clip.keyframes, time)?.transform;
  if (!transform) throw new Error(`Expected an animated transform for ${clip.id}`);
  return transform;
}

/** Linear value of one keyframed property (the solid has no linked-clip mapping). */
function keyframeValueAt(clip: SerializableClip, property: string, time: number): number {
  const keys = (clip.keyframes ?? []).filter((keyframe) => keyframe.property === property).toSorted((a, b) => a.time - b.time);
  if (time <= keys[0].time) return keys[0].value;
  for (let index = 1; index < keys.length; index += 1) {
    const [a, b] = [keys[index - 1], keys[index]];
    if (time <= b.time) return b.time === a.time ? b.value : a.value + (b.value - a.value) * (time - a.time) / (b.time - a.time);
  }
  return keys[keys.length - 1].value;
}

/** A composition stored with an older template revision, to run the upgrade path. */
function storedBefore(current: Composition, editClip: (clip: SerializableClip) => SerializableClip): Composition {
  return {
    ...current,
    transitionComp: { ...current.transitionComp!, templateParamsKey: JSON.stringify({ params: [], revision: [1, 0] }) },
    timelineData: { ...current.timelineData!, clips: current.timelineData!.clips.map(editClip) },
  };
}

/**
 * The incoming clip as an older revision stored it: one reveal mask in `stored`
 * geometry, keyed only at the segment start (collapsed) and end (the shape).
 */
function storedWithGeometry(clip: SerializableClip, stored: NonNullable<SerializableClip['masks']>[number]): SerializableClip {
  return {
    ...clip,
    masks: [stored],
    keyframes: clip.keyframes
      ?.filter((keyframe) => !keyframe.pathValue || keyframe.id.endsWith(':start') || keyframe.id.endsWith(':end'))
      .map((keyframe) => {
        if (!keyframe.pathValue) return keyframe;
        const vertices = keyframe.id.endsWith(':end') ? structuredClone(stored.vertices) : collapseMaskVertices(stored.vertices);
        return { ...keyframe, pathValue: { ...keyframe.pathValue, vertices } };
      }),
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

  it('X22: a Dip fades its color over the clips to full cover at the middle and switches the clips under it', () => {
    for (const type of ['dip-to-black', 'dip-to-white', 'dip-to-color']) {
      const composition = buildComposition(type);
      // The first track is drawn on top.
      expect(composition.timelineData!.tracks[0].id, type).toBe('transition-comp-track:transition-1:solid');
      const solid = clipById(composition.timelineData!, SOLID_ID);
      const outgoing = clipById(composition.timelineData!, OUTGOING_ID);
      const incoming = clipById(composition.timelineData!, INCOMING_ID);
      const opacity = (clip: SerializableClip, time: number) => clip.id === SOLID_ID
        ? keyframeValueAt(clip, 'opacity', time)
        : transformAt(clip, time).opacity;
      expect([0, 0.25, 0.5, 0.75, 1].map((time) => opacity(solid, time)), type).toEqual([0, 0.25, 0.5, 0.75, 1].map((time) => expect.closeTo(1 - Math.abs(2 * time - 1), 5)));
      // Picture at 25 %: half the outgoing clip, half the color; at 75 % the same for the incoming clip.
      expect(opacity(outgoing, 0.25), type).toBeCloseTo(1);
      expect(opacity(incoming, 0.25), type).toBeCloseTo(0);
      expect(opacity(outgoing, 0.75), type).toBeCloseTo(0);
      expect(opacity(incoming, 0.75), type).toBeCloseTo(1);
      // The switch happens while the color covers at least 98 %.
      expect(opacity(solid, 0.49), type).toBeGreaterThan(0.97);
      expect(opacity(solid, 0.51), type).toBeGreaterThan(0.97);
    }
  });

  it('X22: upgrades a stored revision-0 Dip and keeps an opacity the user edited', () => {
    const definition = getTransition('dip-to-black')!;
    const currentRecipe = definition.recipe;
    const buildRevision0 = (edit: (clip: SerializableClip) => SerializableClip) => {
      (definition as { recipe: typeof currentRecipe }).recipe = definition.previousRecipe!;
      try {
        return storedBefore(buildComposition('dip-to-black'), edit);
      } finally {
        (definition as { recipe: typeof currentRecipe }).recipe = currentRecipe;
      }
    };
    const current = buildComposition('dip-to-black');
    Logger.clear();
    const upgraded = buildComposition('dip-to-black', undefined, buildRevision0((clip) => clip));
    for (const id of [SOLID_ID, OUTGOING_ID, INCOMING_ID]) {
      expect(clipById(upgraded.timelineData!, id).keyframes, id).toEqual(clipById(current.timelineData!, id).keyframes);
    }
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(0);

    const edited = buildRevision0((clip) => clip.id === OUTGOING_ID
      ? { ...clip, keyframes: clip.keyframes?.map((keyframe, index) => index === 0 ? { ...keyframe, value: 0.8 } : keyframe) }
      : clip);
    Logger.clear();
    const kept = buildComposition('dip-to-black', undefined, edited);
    expect(clipById(kept.timelineData!, OUTGOING_ID).keyframes!.map((keyframe) => keyframe.value)).toContain(0.8);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(1);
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

  it('X19: a Wipe crosses the frame over the whole transition: hidden at the start, half at 50 %, covered at the end', () => {
    const incoming = clipById(buildComposition('wipe-left').timelineData!, INCOMING_ID);
    // wipe-left reveals everything right of the mask's left edge (its position.x).
    const visibleShare = (time: number) => {
      const [left] = maskSpanX(masksAt(incoming, time)[0]);
      return Math.min(1, Math.max(0, 1 - left));
    };
    expect(visibleShare(0)).toBe(0);
    expect(visibleShare(0.25)).toBeCloseTo(0.25, 1);
    expect(visibleShare(0.5)).toBeCloseTo(0.5, 2);
    expect(visibleShare(0.75)).toBeCloseTo(0.75, 1);
    expect(visibleShare(1)).toBe(1);
    // The feather (24 px) has left the frame at both ends.
    expect(maskSpanX(masksAt(incoming, 0)[0])[0]).toBeGreaterThan(1.02);
    expect(maskSpanX(masksAt(incoming, 1)[0])[0]).toBeLessThan(-0.02);
  });

  it('X19: Iris and Barn Door end shapes just cover the frame, so the reveal is not done after a quarter', () => {
    const inside = (vertices: { x: number; y: number }[], x: number, y: number) => {
      let hit = false;
      for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i, i += 1) {
        const a = vertices[i], b = vertices[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    };
    const coversFrame = (vertices: { x: number; y: number }[]) => Array.from({ length: 21 }, (_, i) => i / 20)
      .every((t) => inside(vertices, t, 0) && inside(vertices, t, 1) && inside(vertices, 0, t) && inside(vertices, 1, t));
    for (const type of ['circle-iris', 'oval-iris', 'star-iris', 'triangle-iris', 'diamond-iris', 'cross-iris', 'square-iris', 'barn-door-horizontal', 'barn-door-vertical']) {
      const incoming = clipById(buildComposition(type).timelineData!, INCOMING_ID);
      const at = (time: number) => masksAt(incoming, time)[0].vertices;
      expect(coversFrame(at(1)), type).toBe(true);
      // Covered only near the end (the last stretch moves the feathered edge out of the frame):
      // at 60 % part of the frame still shows the outgoing clip.
      expect(coversFrame(at(0.6)), type).toBe(false);
      expect(coversFrame(at(0.5)), type).toBe(false);
    }
    // The feather counts pixels of the composition: a portrait frame needs a wider horizontal margin.
    const reach = (frame?: { width: number; height: number }) => {
      const { masks } = buildMaskMaterializationFromRecipe(getTransition('barn-door-horizontal')!.recipe, 'incoming', 'clip', 1, 0, 'fitted', frame);
      const [left, right] = maskSpanX(masks[0]);
      return { outside: -left, feather: masks[0].feather, right };
    };
    const portrait = reach({ width: 1080, height: 1920 });
    expect(portrait.outside).toBeCloseTo((2.5 * portrait.feather) / 1080);
    expect(reach().outside).toBeCloseTo((2.5 * portrait.feather) / 1920);
    const barn = clipById(buildComposition('barn-door-horizontal').timelineData!, INCOMING_ID);
    const [barnLeft, barnRight] = maskSpanX(masksAt(barn, 0.5)[0]);
    expect(barnRight - barnLeft).toBeGreaterThan(0.5);
    expect(barnRight - barnLeft).toBeLessThan(0.7);
  });

  it('X19: upgrades reveal masks stored with the oversized shapes and keeps a mask the user edited', () => {
    const current = buildComposition('circle-iris');
    const primitive = getTransition('circle-iris')!.recipe.find((candidate) => candidate.kind === 'mask')!;
    // The stored composition as revision 2 wrote it: the oversized circle and its end path keyframe.
    const oversized = (clip: SerializableClip): SerializableClip => (clip.id === INCOMING_ID
      ? storedWithGeometry(clip, buildGenericRevealMask(clip.masks![0].id, primitive as never, 'legacy'))
      : clip);
    const stale = storedBefore(current, oversized);
    expect(maskSpanX(masksAt(clipById(stale.timelineData!, INCOMING_ID), 1)[0])[1]).toBeGreaterThan(2.5);
    Logger.clear();
    const upgraded = buildComposition('circle-iris', undefined, stale);
    expect(maskSpanX(masksAt(clipById(upgraded.timelineData!, INCOMING_ID), 1)[0])[1]).toBeLessThan(1.5);
    expect(Logger.search('Upgraded a stored transition composition')).toHaveLength(1);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(0);

    // A mask the user changed inside the composition stays as it is, and the upgrade says so.
    const edited = storedBefore(current, (clip) => {
      const old = oversized(clip);
      return old.id === INCOMING_ID ? { ...old, masks: [{ ...old.masks![0], feather: 5 }] } : old;
    });
    Logger.clear();
    const kept = buildComposition('circle-iris', undefined, edited);
    expect(clipById(kept.timelineData!, INCOMING_ID).masks?.[0].feather).toBe(5);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(1);
  });

  it('Nachtrag 2: iris shapes keep their proportions and a narrow edge relative to the frame at any size', () => {
    const iris = (type: string, frame: { width: number; height: number }) => {
      const recipe = getTransition(type)!.recipe;
      const { masks, keyframes } = buildMaskMaterializationFromRecipe(recipe, 'incoming', 'clip', 1, 0, 'fitted', frame);
      const half = keyframes.find((keyframe) => keyframe.time === 0.5)!.pathValue!.vertices;
      // In frame pixels around the center.
      const px = half.map((vertex) => [(vertex.x - 0.5) * frame.width, (vertex.y - 0.5) * frame.height] as const);
      return { mask: masks[0], half, px };
    };
    for (const frame of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1080, height: 1920 }]) {
      const shortSide = Math.min(frame.width, frame.height);
      for (const type of ['circle-iris', 'diamond-iris', 'cross-iris', 'star-iris']) {
        const { mask, half } = iris(type, frame);
        // Edge: a Gaussian of 1.2 % of the short side (13 px at 1080p), not a fixed 80 px.
        expect(mask.feather / shortSide, `${type} ${frame.width}x${frame.height}`).toBeCloseTo(0.012, 3);
        // Half the transition reveals half the frame.
        expect(getFrameCoverage(half.map((vertex) => [vertex.x, vertex.y] as const)), type).toBeCloseTo(0.5, 2);
      }
      // A circle is round in pixels, whatever the aspect ratio.
      const circle = iris('circle-iris', frame).px;
      const radii = circle.map(([x, y]) => Math.hypot(x, y));
      expect(Math.min(...radii) / Math.max(...radii)).toBeGreaterThan(0.99);
      // The star keeps its points: tips 2.5 / 1.05 as far out as the notches, and its blurred edge
      // (2.5 standard deviations) stays far inside the arms, so the star cannot blur into a disc.
      const { px: star, mask: starMask } = iris('star-iris', frame);
      const starRadii = star.map(([x, y]) => Math.hypot(x, y));
      const inner = Math.min(...starRadii);
      expect(Math.max(...starRadii) / inner).toBeCloseTo(2.5 / 1.05, 2);
      expect((2.5 * starMask.feather) / inner).toBeLessThan(0.2);
    }
    // Wipe and Barn Door edges keep their 1080p width relative to the frame.
    const feather = (type: string, frame: { width: number; height: number }) =>
      buildMaskMaterializationFromRecipe(getTransition(type)!.recipe, 'incoming', 'clip', 1, 0, 'fitted', frame).masks[0].feather;
    expect(feather('wipe-left', { width: 1920, height: 1080 })).toBe(24);
    expect(feather('wipe-left', { width: 1280, height: 720 })).toBe(16);
    expect(feather('barn-door-horizontal', { width: 1920, height: 1080 })).toBe(60);
    expect(feather('barn-door-horizontal', { width: 1280, height: 720 })).toBe(40);
    expect(feather('barn-door-horizontal', { width: 1080, height: 1920 })).toBe(60);
  });

  it('Nachtrag 2: upgrades iris masks stored by revisions 3 and 4 and keeps a mask the user edited', () => {
    const current = buildComposition('star-iris');
    const primitive = getTransition('star-iris')!.recipe.find((candidate) => candidate.kind === 'mask')!;
    const frame = { width: 1920, height: 1080 };
    const stretched = (clip: SerializableClip): SerializableClip => (clip.id === INCOMING_ID
      ? storedWithGeometry(clip, buildGenericRevealMask(clip.masks![0].id, primitive as never, 'stretched', frame))
      : clip);
    const stale = storedBefore(current, stretched);
    expect(clipById(stale.timelineData!, INCOMING_ID).masks![0].feather).toBe(80);
    Logger.clear();
    const upgraded = clipById(buildComposition('star-iris', undefined, stale).timelineData!, INCOMING_ID);
    expect(upgraded.masks![0].feather).toBeCloseTo(13, 0);
    expect(upgraded.keyframes!.filter((keyframe) => keyframe.pathValue).length).toBeGreaterThan(2);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(0);

    const edited = storedBefore(current, (clip) => {
      const old = stretched(clip);
      return old.id === INCOMING_ID ? { ...old, masks: [{ ...old.masks![0], feather: 30 }] } : old;
    });
    Logger.clear();
    const kept = buildComposition('star-iris', undefined, edited);
    expect(clipById(kept.timelineData!, INCOMING_ID).masks?.[0].feather).toBe(30);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(1);
  });

  it('X23: places each overlay band at its center in frame units, so Film Burn sweeps across the frame', () => {
    const composition = buildComposition('film-burn');
    const overlay = clipById(composition.timelineData!, 'transition-comp:transition-1:overlay:0');
    const keys = overlay.keyframes!.filter((keyframe) => keyframe.property === 'position.x').map((keyframe) => keyframe.value);
    // centerX -0.15 → 0.56 of the frame; the band is drawn in the middle of a full-frame canvas.
    expect(keys[0]).toBeCloseTo(-1.3);
    expect(keys[1]).toBeCloseTo(0.12);
    expect(overlay.transform.position.x).toBeCloseTo(-1.3);
  });

  it('X23: upgrades overlay keyframes stored half a frame off and keeps the user\'s own edit', () => {
    const current = buildComposition('light-sweep');
    const overlayId = 'transition-comp:transition-1:overlay:0';
    // Revision 3 wrote centerX itself into position.x: value = layerX / 2 + 0.5.
    const legacy = (clip: SerializableClip): SerializableClip => clip.id.includes(':overlay:')
      ? { ...clip, keyframes: clip.keyframes?.map((keyframe) => keyframe.property === 'position.x' ? { ...keyframe, value: keyframe.value / 2 + 0.5 } : keyframe) }
      : clip;
    const stale = storedBefore(current, legacy);
    Logger.clear();
    const upgraded = buildComposition('light-sweep', undefined, stale);
    const positions = (data: CompositionTimelineData) => clipById(data, overlayId).keyframes!
      .filter((keyframe) => keyframe.property === 'position.x').map((keyframe) => keyframe.value);
    expect(positions(upgraded.timelineData!)).toEqual(positions(current.timelineData!));
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(0);

    const edited = storedBefore(current, (clip) => {
      const old = legacy(clip);
      return old.id === overlayId
        ? { ...old, keyframes: old.keyframes?.map((keyframe, index) => index === 0 ? { ...keyframe, value: keyframe.value + 0.4 } : keyframe) }
        : old;
    });
    const editedValue = clipById(edited.timelineData!, overlayId).keyframes![0].value;
    Logger.clear();
    const kept = buildComposition('light-sweep', undefined, edited);
    expect(clipById(kept.timelineData!, overlayId).keyframes!.map((keyframe) => keyframe.value)).toContain(editedValue);
    expect(Logger.search('generated items edited inside it were kept')).toHaveLength(1);
  });

  it('X15: the Seed moves the Water Drop and Swirl center; seed 0 keeps it in the middle', () => {
    for (const type of ['water-drop', 'swirl']) {
      const centers = (seed: number) => {
        const data = buildComposition(type, undefined, undefined, { seed }).timelineData!;
        return [OUTGOING_ID, INCOMING_ID].map((id) => {
          const effect = clipById(data, id).effects!.find((candidate) => candidate.id.startsWith('transition-effect:'))!;
          return [effect.params.centerX, effect.params.centerY];
        });
      };
      expect(centers(0), type).toEqual([[0.5, 0.5], [0.5, 0.5]]);
      const [outgoing, incoming] = centers(777);
      expect(outgoing, type).toEqual(incoming);
      expect(outgoing, type).not.toEqual([0.5, 0.5]);
      for (const value of outgoing as number[]) expect(Math.abs(value - 0.5), type).toBeLessThanOrEqual(0.12);
      expect(centers(778), type).not.toEqual(centers(777));
    }
  });

  it('X15: the Seed changes Puzzle Push directions and the Magnetic Tiles order; seed 0 keeps the fixed pattern', () => {
    for (const type of ['puzzle-push', 'magnetic-tiles']) {
      const panelStarts = (seed: number) => buildComposition(type, undefined, undefined, { seed }).timelineData!.clips
        .filter((clip) => clip.id.includes('panel'))
        .map((clip) => (clip.keyframes ?? []).filter((keyframe) => keyframe.property === 'position.x' || keyframe.property === 'position.y')
          .toSorted((a, b) => a.time - b.time || a.property.localeCompare(b.property)).slice(0, 2).map((keyframe) => keyframe.value));
      const seed0 = panelStarts(0);
      expect(seed0.length, type).toBeGreaterThan(0);
      expect(panelStarts(777), type).not.toEqual(seed0);
      expect(panelStarts(0), type).toEqual(seed0);
    }
  });
});

