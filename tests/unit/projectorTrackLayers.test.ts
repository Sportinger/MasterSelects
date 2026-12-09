import { describe, expect, it } from 'vitest';
import { ProjectorTrackCollector, projectorGapAmount } from '../../src/services/projectorTrack/projectorTrackLayers';
import { DEFAULT_TRACK_PROJECTOR } from '../../src/types/trackProjector';
import type { Layer } from '../../src/types/layers';

const layer = (id: string, extra: Partial<Layer> = {}): Layer => ({
  id, name: id, visible: true, opacity: 1, blendMode: 'normal', source: { type: 'text' }, effects: [],
  position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: 0, ...extra,
});
const projectorTrack = { id: 'p', name: 'Projector', projector: { ...DEFAULT_TRACK_PROJECTOR, lumens: 5000 } };
const clips = [{ trackId: 'p', startTime: 2, duration: 3 }, { trackId: 'm', startTime: 0, duration: 10 }];

function build(content: Layer[], time: number): Layer[] {
  const collector = new ProjectorTrackCollector(), layers: Layer[] = [];
  collector.begin({ id: 'top', name: 'top' }, layers); layers.push(layer('top'));
  collector.begin(projectorTrack, layers); layers.push(...content);
  collector.begin({ id: 'm', name: 'm' }, layers); layers.push(layer('model'));
  return collector.finish(layers, { compositionId: 'c', time, clips });
}

describe('projector track', () => {
  it('composes everything on the track into one projector picture and leaves other tracks alone', () => {
    const result = build([layer('text'), layer('mesh', { is3D: true })], 3);
    expect(result.map(item => item.id)).toEqual(['top', 'c_projector_p', 'model']);
    expect(result[1].is3D).toBe(true);
    expect(result[1].effects[0]).toMatchObject({ type: 'projector-light', params: { lumens: 5000, roomLight: 0 } });
    expect(result[1].source?.nestedComposition?.layers.map(item => [item.id, !!item.is3D])).toEqual([['text', false], ['mesh', true]]);
  });

  it('keeps the settings of a clip with its own Projector effect and shows that clip flat', () => {
    const own = { id: 'e', name: 'Projector', type: 'projector-light', enabled: true, params: { lumens: 900 } } as Layer['effects'][number];
    const [, projector] = build([layer('clip', { is3D: true, effects: [own] })], 3);
    expect(projector.effects[0].params).toMatchObject({ lumens: 900 });
    expect(projector.source?.nestedComposition?.layers[0].is3D).toBe(false);
  });

  it('stays on with a black picture and room light where the track has no clip', () => {
    const [, projector] = build([], 8);
    expect(projector.source?.nestedComposition?.layers).toEqual([]);
    expect(projector.effects[0].params).toMatchObject({ roomLight: DEFAULT_TRACK_PROJECTOR.gapLight });
  });

  it('fades the room light at clip edges', () => {
    expect([2, 4.9, 5, 5.25, 5.5, 1.75].map(time => projectorGapAmount('p', clips, time))).toEqual([0, 0, 0, 0.5, 1, 0.5]);
    expect(projectorGapAmount('empty', clips, 0)).toBe(1);
  });
});
