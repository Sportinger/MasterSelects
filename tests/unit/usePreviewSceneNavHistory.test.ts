import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const history = vi.hoisted(() => ({ startBatch: vi.fn(), endBatch: vi.fn() }));
vi.mock('../../src/stores/historyStore', () => history);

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
