import { describe, expect, it } from 'vitest';

import { resolveCanvasClickSceneNavCamera } from '../../src/components/preview/usePreviewModeState';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';

const camera = { id: 'cam', trackId: 'v1', source: { type: 'camera' } } as unknown as TimelineClip;
const visibleTrack = { id: 'v1', type: 'video', visible: true } as unknown as TimelineTrack;

function resolve(overrides: Partial<Parameters<typeof resolveCanvasClickSceneNavCamera>[0]> = {}) {
  return resolveCanvasClickSceneNavCamera({
    activeCameraClipAtPlayhead: camera,
    editMode: false,
    isEditableSource: true,
    sceneNavEnabled: false,
    sourceMonitorActive: false,
    tracks: [visibleTrack],
    ...overrides,
  });
}

describe('scene camera a canvas click makes the navigation target', () => {
  it('is the active camera of the edited composition', () => {
    expect(resolve()).toBe(camera);
  });

  it.each([
    ['no camera at the playhead', { activeCameraClipAtPlayhead: null }],
    ['a camera already navigates', { sceneNavEnabled: true }],
    ['the preview shows another composition', { isEditableSource: false }],
    ['Edit mode with its own camera', { editMode: true }],
    ['the source monitor', { sourceMonitorActive: true }],
    ['a hidden camera track', { tracks: [{ ...visibleTrack, visible: false }] }],
    ['a locked camera track', { tracks: [{ ...visibleTrack, locked: true }] }],
  ] as const)('is none for %s', (_label, overrides) => {
    expect(resolve(overrides as Partial<Parameters<typeof resolveCanvasClickSceneNavCamera>[0]>)).toBeNull();
  });
});
