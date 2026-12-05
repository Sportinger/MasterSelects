import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const history = vi.hoisted(() => ({ startBatch: vi.fn(), endBatch: vi.fn() }));
vi.mock('../../src/stores/historyStore', () => history);
// Each input event owns a gesture; a key's own automatic gesture ends soon after the key goes
// down. A frame callback bound to an ended gesture is skipped, like the real binding does.
const owners = vi.hoisted(() => ({ current: 'none', alive: new Set<string>() }));
vi.mock('../../src/services/project/repository/transaction/editorGestureOwnership', () => ({
  bindEditorGestureCallback: <T extends unknown[]>(action: (...args: T) => void) => {
    const owner = owners.current;
    return (...args: T) => { if (owners.alive.has(owner)) action(...args); };
  },
}));

const session = vi.hoisted(() => ({ current: null as object | null }));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({
  getEditorRepositorySession: () => session.current,
}));
const pauseWrite = vi.hoisted(() => ({ holdSceneCameraNavCommit: vi.fn(), scheduleSceneCameraNavCommit: vi.fn() }));
vi.mock('../../src/services/sceneCameraNavCommit', () => pauseWrite);

import { usePreviewSceneNavHistory } from '../../src/components/preview/usePreviewSceneNavHistory';
import {
  getSceneCameraNavDraft,
  isSceneCameraNavGestureActive,
  resetSceneCameraNavDraftsForTests,
  stageSceneCameraNavDraft,
} from '../../src/services/sceneCameraNavDraft';

afterEach(() => {
  resetSceneCameraNavDraftsForTests();
  history.startBatch.mockClear();
  history.endBatch.mockClear();
  pauseWrite.holdSceneCameraNavCommit.mockClear();
  pauseWrite.scheduleSceneCameraNavCommit.mockClear();
  session.current = null;
});

describe('preview scene navigation history', () => {
  it('keeps overlapping gestures in one batch and writes the pose when the last one ends', () => {
    const { result } = renderHook(() => usePreviewSceneNavHistory(false));
    const commit = vi.fn(() => {
      // The pose is written inside the still open batch.
      expect(history.endBatch).not.toHaveBeenCalled();
    });

    act(() => result.current.startSceneNavHistoryBatch('Scene look'));
    act(() => result.current.startSceneNavHistoryBatch('Scene move'));
    expect(history.startBatch).toHaveBeenCalledOnce();
    expect(isSceneCameraNavGestureActive()).toBe(true);
    stageSceneCameraNavDraft('cam', 1, { positionX: 2 }, commit);

    act(() => result.current.endSceneNavHistoryBatch('Scene move'));
    expect(commit).not.toHaveBeenCalled();
    expect(history.endBatch).not.toHaveBeenCalled();
    expect(getSceneCameraNavDraft('cam', 1)).toEqual({ positionX: 2 });

    act(() => result.current.endSceneNavHistoryBatch('Scene look'));
    expect(commit).toHaveBeenCalledOnce();
    expect(history.endBatch).toHaveBeenCalledOnce();
    expect(isSceneCameraNavGestureActive()).toBe(false);

    act(() => result.current.endSceneNavHistoryBatch('Scene look'));
    expect(history.endBatch).toHaveBeenCalledOnce();
  });

  it('with a project session leaves the pose staged at the release for the pause write', () => {
    session.current = {};
    const { result } = renderHook(() => usePreviewSceneNavHistory(false));
    const commit = vi.fn();

    act(() => result.current.startSceneNavHistoryBatch('Scene look'));
    expect(pauseWrite.holdSceneCameraNavCommit).toHaveBeenCalledOnce();
    act(() => result.current.startSceneNavHistoryBatch('Scene move'));
    stageSceneCameraNavDraft('cam', 1, { positionZ: -3 }, commit);
    act(() => result.current.endSceneNavHistoryBatch('Scene look'));
    act(() => result.current.endSceneNavHistoryBatch('Scene move'));

    // The release writes nothing: the picture keeps the staged pose, the batch is closed.
    expect(commit).not.toHaveBeenCalled();
    expect(history.endBatch).toHaveBeenCalledOnce();
    expect(isSceneCameraNavGestureActive()).toBe(false);
    expect(getSceneCameraNavDraft('cam', 1)).toEqual({ positionZ: -3 });
    // The first gesture kind names the undo step.
    expect(pauseWrite.scheduleSceneCameraNavCommit).toHaveBeenCalledOnce();
    expect(pauseWrite.scheduleSceneCameraNavCommit).toHaveBeenCalledWith('Scene look');
  });

  it('ends every open gesture without a label and stays out of the edit camera', () => {
    const { result, rerender } = renderHook(({ editCamera }) => usePreviewSceneNavHistory(editCamera), {
      initialProps: { editCamera: false },
    });
    act(() => result.current.startSceneNavHistoryBatch('Scene orbit'));
    act(() => result.current.startSceneNavHistoryBatch('Camera position'));
    act(() => result.current.endSceneNavHistoryBatch());
    expect(history.endBatch).toHaveBeenCalledOnce();

    rerender({ editCamera: true });
    act(() => result.current.startSceneNavHistoryBatch('Scene orbit'));
    expect(history.startBatch).toHaveBeenCalledOnce();
    expect(isSceneCameraNavGestureActive()).toBe(false);
  });
});

describe('frame callbacks of overlapping navigation gestures', () => {
  it('keeps a key move running after its own gesture ends while the right-button look holds the batch', () => {
    const { result } = renderHook(() => usePreviewSceneNavHistory(false));
    owners.current = 'right-button-down';
    owners.alive.add('right-button-down');
    act(() => result.current.startSceneNavHistoryBatch('Scene look'));

    owners.current = 'key-w-down';
    owners.alive.add('key-w-down');
    act(() => result.current.startSceneNavHistoryBatch('Scene move'));
    const tick = vi.fn();
    const boundTick = result.current.bindSceneNavGestureCallback(tick);
    owners.alive.delete('key-w-down');

    boundTick(16);
    boundTick(33);
    expect(tick).toHaveBeenCalledTimes(2);
    expect(tick).toHaveBeenLastCalledWith(33);

    act(() => result.current.endSceneNavHistoryBatch());
    owners.alive.clear();
  });

  it('binds to the current input when no navigation gesture is open', () => {
    const { result } = renderHook(() => usePreviewSceneNavHistory(false));
    owners.current = 'key-d-down';
    owners.alive.add('key-d-down');
    const tick = vi.fn();
    const boundTick = result.current.bindSceneNavGestureCallback(tick);
    boundTick(16);
    owners.alive.delete('key-d-down');
    boundTick(33);
    expect(tick).toHaveBeenCalledOnce();
  });
});
