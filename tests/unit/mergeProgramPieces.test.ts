import { describe, expect, it } from 'vitest';
import { mergeContinuousProgramPieces } from '../../src/services/multicam/mergeProgramPieces';
import type { TimelineClip } from '../../src/types/timeline';

const piece = (id: string, trackId: string, startTime: number, duration: number, inPoint: number, extra: Partial<TimelineClip> = {}) => ({
  id, trackId, startTime, duration, inPoint, outPoint: inPoint + duration, mediaFileId: trackId === 'holger' ? 'h1' : 'j1',
  source: { type: 'video', mediaFileId: trackId === 'holger' ? 'h1' : 'j1' }, linkedGroupId: 'mc', transform: {}, effects: [], ...extra,
}) as unknown as TimelineClip;
const options = { trackIds: new Set(['holger', 'jonas']), groupId: 'mc' };

describe('mergeContinuousProgramPieces', () => {
  it('joins a camera cut to the same camera when the shot continues', () => {
    const clips = [piece('a', 'holger', 10, 2, 100), piece('b', 'holger', 12, 5, 102), piece('c', 'jonas', 17, 3, 50), piece('d', 'holger', 20, 4, 110)];
    const result = mergeContinuousProgramPieces(clips, options);
    expect(result.removed.map(clip => clip.id)).toEqual(['b']);
    expect(result.kept.get('b')).toBe('a');
    expect(result.clips.find(clip => clip.id === 'a')).toMatchObject({ startTime: 10, duration: 7, outPoint: 107 });
    expect(result.clips.map(clip => clip.id)).toEqual(['a', 'c', 'd']);
  });

  it('treats equal transforms written in another key order as one look', () => {
    const a = piece('a', 'holger', 10, 2, 100, { transform: { opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0, z: 0 } } as never });
    const b = piece('b', 'holger', 12, 5, 102, { transform: { position: { z: 0, y: 0, x: 0 }, scale: { y: 1, x: 1 }, opacity: 1 } as never });
    expect(mergeContinuousProgramPieces([a, b], options).removed.map(clip => clip.id)).toEqual(['b']);
  });

  it('keeps cuts that change the source time, the look, or carry keyframes', () => {
    const jump = [piece('a', 'holger', 10, 2, 100), piece('b', 'holger', 12, 5, 140)];
    expect(mergeContinuousProgramPieces(jump, options).removed).toHaveLength(0);
    const graded = [piece('a', 'holger', 10, 2, 100), piece('b', 'holger', 12, 5, 102, { colorGradeMode: 'local', colorCorrection: { enabled: true } as never })];
    expect(mergeContinuousProgramPieces(graded, options).removed).toHaveLength(0);
    const keyed = [piece('a', 'holger', 10, 2, 100), piece('b', 'holger', 12, 5, 102)];
    expect(mergeContinuousProgramPieces(keyed, { ...options, keyframedClipIds: new Set(['b']) }).removed).toHaveLength(0);
    const both = [piece('a', 'holger', 10, 2, 100, { colorGradeMode: 'remote' }), piece('b', 'holger', 12, 5, 102, { colorGradeMode: 'remote' })];
    expect(mergeContinuousProgramPieces(both, options).removed).toHaveLength(1);
  });

  it('joins keyframed pieces by moving the second piece\'s keyframes, and keeps different grade versions apart', () => {
    const remote = (version: string) => ({ colorGradeMode: 'remote' as const, colorCorrection: { activeVersionId: version } as never });
    const pieces = [piece('a', 'holger', 10, 2, 100, remote('v1')), piece('b', 'holger', 12, 5, 102, remote('v1'))];
    const clipKeyframes = new Map([
      ['a', [{ id: 'k1', clipId: 'a', time: 1, property: 'color.v1.n.windowX', value: 0.4 }]],
      ['b', [{ id: 'k2', clipId: 'b', time: 0.5, property: 'color.v1.n.windowX', value: 0.6 }]],
    ]) as never;
    const joined = mergeContinuousProgramPieces(pieces, { ...options, clipKeyframes });
    expect(joined.removed.map(clip => clip.id)).toEqual(['b']);
    expect(joined.keyframes?.get('a')?.map(key => [key.clipId, key.time, key.value])).toEqual([['a', 1, 0.4], ['a', 2.5, 0.6]]);
    const versions = [piece('a', 'holger', 10, 2, 100, remote('beamer')), piece('b', 'holger', 12, 5, 102, remote('normal'))];
    expect(mergeContinuousProgramPieces(versions, options).removed).toHaveLength(0);
  });

  it('joins unlinked pieces on camera tracks (copied compositions) but not pieces of another group', () => {
    const unlinked = [piece('a', 'holger', 10, 2, 100, { linkedGroupId: undefined }), piece('b', 'holger', 12, 5, 102, { linkedGroupId: undefined })];
    expect(mergeContinuousProgramPieces(unlinked, options).removed).toHaveLength(1);
    const foreign = [piece('a', 'holger', 10, 2, 100, { linkedGroupId: 'other' }), piece('b', 'holger', 12, 5, 102, { linkedGroupId: 'other' })];
    expect(mergeContinuousProgramPieces(foreign, options).removed).toHaveLength(0);
  });
});
