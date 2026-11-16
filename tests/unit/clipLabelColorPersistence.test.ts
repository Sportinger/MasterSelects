import { describe, expect, it } from 'vitest';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { convertProjectCompositionToStore } from '../../src/services/project/load/loadTimelineHydration';
import { splitNestedDomain } from '../../src/services/project/repository/domains/nestedOwnership';
import type { Composition } from '../../src/stores/mediaStore';

const transform = { x: 0, y: 0, z: 0, scaleX: 1, scaleY: 1, rotation: 0, anchorX: 0, anchorY: 0, opacity: 1, blendMode: 'normal' };
const clip = (id: string, labelColor?: string) => ({ id, trackId: 'track', name: id, mediaFileId: 'media', sourceType: 'video',
  startTime: 0, duration: 1, inPoint: 0, outPoint: 1, transform, masks: [], keyframes: [], effects: [], ...(labelColor ? { labelColor } : {}) });

describe('clip label color persistence', () => {
  it('saves and restores each clip\'s own color, also for two clips of one media file', () => {
    const composition = {
      id: 'comp', name: 'Labels', type: 'composition', parentId: null, createdAt: 0,
      width: 1920, height: 1080, duration: 1, frameRate: 25, backgroundColor: '#000000',
      timelineData: {
        tracks: [{ id: 'track', name: 'Farbe', type: 'video', height: 60, locked: false, visible: true, muted: false, solo: false }],
        clips: [clip('a', 'green'), clip('b', 'pink'), clip('c')],
        duration: 1,
      },
    } as unknown as Composition;
    const saved = convertCompositions([composition]);
    expect(saved[0].clips.map(c => c.labelColor)).toEqual(['green', 'pink', undefined]);
    expect(() => splitNestedDomain(JSON.parse(JSON.stringify(saved[0].clips[0])), 'ProjectClip')).not.toThrow();
    const [restored] = convertProjectCompositionToStore(JSON.parse(JSON.stringify(saved)));
    expect(restored.timelineData!.clips.map(c => c.labelColor)).toEqual(['green', 'pink', undefined]);
  });
});
