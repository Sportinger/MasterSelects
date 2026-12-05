import { useCallback, useRef } from 'react';

import { bindEditorGestureCallback } from '../../services/project/repository/transaction/editorGestureOwnership';
import { beginSceneCameraNavGesture, endSceneCameraNavGesture } from '../../services/sceneCameraNavDraft';
import { endBatch, startBatch } from '../../stores/historyStore';

type GestureRunner = (action: () => void) => void;

export interface PreviewSceneNavHistory {
  /** Opens the shared batch for a navigation gesture (the label names the gesture kind). */
  startSceneNavHistoryBatch: (label: string) => void;
  /** Ends the gesture of that kind; without a label every open gesture ends. */
  endSceneNavHistoryBatch: (label?: string) => void;
}

/**
 * One history batch and one staged camera pose for overlapping scene-navigation gestures: the
 * right-button look while WASD moves, a wheel dolly during a drag. Each gesture kind ends by its
 * label; when the last one ends, the staged pose is written to the store and the batch closes,
 * which makes the whole navigation one undo step and one saved revision.
 */
export function usePreviewSceneNavHistory(editCameraModeActive: boolean): PreviewSceneNavHistory {
  const openKindsRef = useRef(new Set<string>());
  const gestureRunnerRef = useRef<GestureRunner | null>(null);

  const startSceneNavHistoryBatch = useCallback((label: string) => {
    if (editCameraModeActive) return;
    const kinds = openKindsRef.current;
    const first = kinds.size === 0;
    kinds.add(label);
    if (!first) return;
    startBatch(label);
    beginSceneCameraNavGesture();
    // The pose is written when the gesture ends, often from another event (key-up on the preview
    // after the first key went to the timeline). The bound runner writes it into this gesture.
    gestureRunnerRef.current = bindEditorGestureCallback((action: () => void) => action());
  }, [editCameraModeActive]);

  const endSceneNavHistoryBatch = useCallback((label?: string) => {
    const kinds = openKindsRef.current;
    if (kinds.size === 0) return;
    if (typeof label === 'string') kinds.delete(label);
    else kinds.clear();
    if (kinds.size > 0) return;
    const runner = gestureRunnerRef.current;
    gestureRunnerRef.current = null;
    let finished = false;
    const finish = () => {
      finished = true;
      endSceneCameraNavGesture();
      endBatch();
    };
    if (runner) runner(finish);
    // A gesture the editor already cancelled (window blur, project switch) skips the runner;
    // the pose is still written and staging ends.
    if (!finished) finish();
  }, []);

  return { startSceneNavHistoryBatch, endSceneNavHistoryBatch };
}
