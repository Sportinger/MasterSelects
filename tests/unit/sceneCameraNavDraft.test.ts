import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  applySceneCameraNavDraftToTransform,
  beginSceneCameraNavGesture,
  endSceneCameraNavGesture,
  getSceneCameraNavDraft,
  getSceneCameraNavDraftRevision,
  isSceneCameraNavGestureActive,
  resetSceneCameraNavDraftsForTests,
  stageSceneCameraNavDraft,
} from '../../src/services/sceneCameraNavDraft';
import { resolveSceneClipTransform } from '../../src/engine/scene/SceneTimelineUtils';
import type { ClipTransform } from '../../src/types/timelineCore';
import type { TimelineClip } from '../../src/types/timeline';

const baseTransform: ClipTransform = {
  opacity: 1,
  blendMode: 'normal',
  position: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1 },
  rotation: { x: 0, y: 0, z: 7 },
};

afterEach(() => resetSceneCameraNavDraftsForTests());

describe('scene camera navigation draft', () => {
  it('merges samples of one gesture and writes the final pose once at the end', () => {
    const commit = vi.fn();
    beginSceneCameraNavGesture();
    expect(isSceneCameraNavGestureActive()).toBe(true);
    const revision = getSceneCameraNavDraftRevision();

    stageSceneCameraNavDraft('cam', 2, { positionX: 1, positionY: 2 }, commit);
    stageSceneCameraNavDraft('cam', 2, { positionX: 3, rotationY: 45 }, commit);

    expect(getSceneCameraNavDraftRevision()).toBeGreaterThan(revision);
    expect(getSceneCameraNavDraft('cam', 2)).toEqual({ positionX: 3, positionY: 2, rotationY: 45 });
    expect(commit).not.toHaveBeenCalled();

    endSceneCameraNavGesture();

    expect(isSceneCameraNavGestureActive()).toBe(false);
    expect(commit).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledWith('cam', { positionX: 3, positionY: 2, rotationY: 45 }, 2);
    expect(getSceneCameraNavDraft('cam', 2)).toBeNull();
  });

  it('applies only at its own clip time and keeps the transform object without a draft', () => {
    expect(applySceneCameraNavDraftToTransform('cam', 2, baseTransform)).toBe(baseTransform);
    stageSceneCameraNavDraft('cam', 2, { positionZ: -4, rotationX: 10 }, vi.fn());

    expect(applySceneCameraNavDraftToTransform('cam', 2.5, baseTransform)).toBe(baseTransform);
    expect(applySceneCameraNavDraftToTransform('other', 2, baseTransform)).toBe(baseTransform);
    expect(applySceneCameraNavDraftToTransform('cam', 2, baseTransform)).toEqual({
      ...baseTransform,
      position: { x: 0, y: 0, z: -4 },
      rotation: { x: 10, y: 0, z: 7 },
    });
  });

  it('commits the pose of an earlier time before staging at a new time', () => {
    const commit = vi.fn();
    stageSceneCameraNavDraft('cam', 1, { positionX: 1 }, commit);
    stageSceneCameraNavDraft('cam', 3, { positionY: 5 }, commit);

    expect(commit).toHaveBeenCalledWith('cam', { positionX: 1 }, 1);
    expect(getSceneCameraNavDraft('cam', 1)).toBeNull();
    expect(getSceneCameraNavDraft('cam', 3)).toEqual({ positionY: 5 });
  });

  it('holds an unkeyed pose at every time while playback moves the playhead', () => {
    const commit = vi.fn();
    beginSceneCameraNavGesture();
    // Playback: every sample arrives at a new playhead time.
    stageSceneCameraNavDraft('cam', null, { rotationY: 10 }, commit);
    stageSceneCameraNavDraft('cam', null, { rotationY: 20, positionX: 1 }, commit);
    stageSceneCameraNavDraft('cam', null, { rotationY: 30 }, commit);

    expect(commit).not.toHaveBeenCalled();
    for (const time of [0, 2.04, 2.08, 7.5]) {
      expect(getSceneCameraNavDraft('cam', time)).toEqual({ rotationY: 30, positionX: 1 });
    }
    expect(applySceneCameraNavDraftToTransform('cam', 4.2, baseTransform).rotation.y).toBe(30);

    endSceneCameraNavGesture();

    expect(commit).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledWith('cam', { rotationY: 30, positionX: 1 }, null);
    expect(getSceneCameraNavDraft('cam', 2)).toBeNull();
  });

  it('commits an unkeyed pose before a keyed sample takes over, and the other way round', () => {
    const commit = vi.fn();
    stageSceneCameraNavDraft('cam', null, { positionX: 1 }, commit);
    stageSceneCameraNavDraft('cam', 2, { positionY: 5 }, commit);
    expect(commit).toHaveBeenLastCalledWith('cam', { positionX: 1 }, null);

    stageSceneCameraNavDraft('cam', null, { positionZ: 3 }, commit);
    expect(commit).toHaveBeenLastCalledWith('cam', { positionY: 5 }, 2);
    expect(getSceneCameraNavDraft('cam', 9)).toEqual({ positionZ: 3 });
  });

  it('is read by the render-side camera transform resolution', () => {
    const camera = {
      id: 'cam',
      trackId: 'track',
      startTime: 10,
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      source: { type: 'camera' },
      transform: baseTransform,
    } as unknown as TimelineClip;
    stageSceneCameraNavDraft('cam', 2, { positionX: 8, rotationY: 30 }, vi.fn());

    const resolved = resolveSceneClipTransform(camera, 2, 12, { clips: [camera], clipKeyframes: new Map() });

    expect(resolved.position.x).toBe(8);
    expect(resolved.rotation.y).toBe(30);
    expect(resolveSceneClipTransform(camera, 1, 11, { clips: [camera], clipKeyframes: new Map() }).position.x).toBe(0);
  });
});
