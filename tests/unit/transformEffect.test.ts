import { describe, expect, it } from 'vitest';
import { apply3, invert3, multiply3, transformMatrix, type Matrix3 } from '../../src/effects/distort/transform/geometry';
import { prepareTransformEffects } from '../../src/effects/distort/transform/canvas';
import { getDefaultParams } from '../../src/effects';
import { liveNotesRange } from '../../src/services/livePitch/liveNotesParameterMapping';
import { canvasPlacement } from '../../src/utils/photoCanvasPlacement';
import type { Layer } from '../../src/types/layers';

const ASPECT = 16 / 9;
const near = (point: { x: number; y: number }, x: number, y: number) => { expect(point.x).toBeCloseTo(x, 5); expect(point.y).toBeCloseTo(y, 5); };
const effect = (id: string, params: Record<string, number | boolean | string>, type = 'transform') =>
  ({ id, name: id, type, enabled: true, params: { ...getDefaultParams(type), ...params } }) as Layer['effects'][number];
const layer = (over: Partial<Layer> = {}) => ({ id: 'l', position: { x: 0.5, y: 0, z: 0 }, scale: { x: 0.5, y: 0.5 }, rotation: { x: 0, y: 0, z: 0.3 }, effects: [], ...over }) as unknown as Layer;
const HD = { width: 1920, height: 1080 };

describe('Transform effect', () => {
  it('leaves the picture alone at its defaults and turns the way the Transform tab turns', () => {
    const identity = transformMatrix(getDefaultParams('transform'), ASPECT);
    near(apply3(identity, { x: 0.1, y: 0.8 }), 0.1, 0.8);
    // canvasPlacement maps the composition to the clip, so its inverse is the tab's own movement.
    const tab = invert3([...canvasPlacement(layer({ position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: Math.PI / 6 } }), 1920, 1080, 1920, 1080), 0, 0, 1])!;
    const turned = apply3(tab, { x: 0.9, y: 0.4 });
    near(apply3(transformMatrix({ rotation: 30 }, ASPECT), { x: 0.9, y: 0.4 }), turned.x, turned.y);
  });

  it('has nothing to draw at zoom 0 or edge-on', () => {
    expect(invert3(transformMatrix({ zoom: 0 }, ASPECT))).toBeNull();
    expect(invert3(transformMatrix({ yaw: 90 }, ASPECT))).toBeNull();
  });

  it('places the clip once and turns every stacked effect around the moved picture', () => {
    const result = prepareTransformEffects(layer(), [effect('a', { positionX: 0.1 }), effect('b', { rotation: 45 })], HD, HD,
      { skipEffects: false, keepFrame: false, canvas: null })!;
    expect(result.onCanvas).toBe(true);
    expect(result.layer.scale).toEqual({ x: 1, y: 1 });
    const [a, b] = result.effects.map(item => item.params);
    near({ x: Number(a.centerX), y: Number(a.centerY) }, 0.75, 0.5);
    near({ x: Number(b.centerX), y: Number(b.centerY) }, 0.85, 0.5);
    expect(a.placement0).toBeDefined();
    expect(b.placement0).toBeUndefined();
    // The middle of the stage picture where the clip sits reads the middle of the clip.
    const read = multiply3([a.placement0, a.placement1, a.placement2, a.placement3, a.placement4, a.placement5, 0, 0, 1] as Matrix3, invert3(transformMatrix(a, ASPECT, { x: 0.75, y: 0.5 }))!);
    near(apply3(read, { x: 0.85, y: 0.5 }), 0.5, 0.5);
  });

  it('keeps the own frame of masked and tilted clips', () => {
    const options = { skipEffects: false, keepFrame: true, canvas: null };
    expect(prepareTransformEffects(layer(), [effect('a', {})], { width: 1000, height: 1000 }, HD, options)).toMatchObject({ onCanvas: false, effects: [{ params: { frameAspect: 1 } }] });
    expect(prepareTransformEffects(layer({ rotation: { x: 0.5, y: 0, z: 0 } }), [effect('a', {})], HD, HD, { ...options, keepFrame: false })?.onCanvas).toBe(false);
    expect(prepareTransformEffects(layer(), [effect('m', {}, 'mirror')], HD, HD, options)).toBeNull();
  });
});

describe('Live Notes range', () => {
  const target = (property: string, currentValue: number, min: number, max: number) => ({ clipId: 'c', property, label: property, currentValue, min, max });
  it('lets silence keep the set value and keeps the picture in reach', () => {
    expect(liveNotesRange(target('scale.x', 1, -4, 4), 'level')).toEqual({ min: 1, max: 2 });
    expect(liveNotesRange(target('rotation.z', 10, -360, 360), 'kick')).toEqual({ min: 10, max: 100 });
    expect(liveNotesRange(target('effect.x.zoom', 1, 0, 4), 'kick')).toEqual({ min: 1, max: 2 });
    expect(liveNotesRange(target('effect.x.twist', 0, -360, 360), 'kick')).toEqual({ min: 0, max: 360 });
  });
  it('drives plain amounts and the clocks through the full range', () => {
    expect(liveNotesRange(target('opacity', 1, 0, 1), 'level')).toEqual({ min: 0, max: 1 });
    expect(liveNotesRange(target('rotation.z', 0, -360, 360), 'barPhase')).toEqual({ min: -360, max: 360 });
  });
});
