import { useCallback, useRef } from 'react';

import { bindEditorGestureCallback } from '../../services/project/repository/transaction/editorGestureOwnership';
import { getEditorRepositorySession } from '../../services/project/repository/transaction/editorMutationRuntime';
import { holdSceneCameraNavCommit, scheduleSceneCameraNavCommit } from '../../services/sceneCameraNavCommit';
import { beginSceneCameraNavGesture, endSceneCameraNavGesture } from '../../services/sceneCameraNavDraft';
import { endBatch, startBatch } from '../../stores/historyStore';

type GestureRunner = (action: () => void) => void;

export interface PreviewSceneNavHistory {
  /** Opens the shared batch for a navigation gesture (the label names the gesture kind). */
  startSceneNavHistoryBatch: (label: string) => void;
  /** Ends the gesture of that kind; without a label every open gesture ends. */
  endSceneNavHistoryBatch: (label?: string) => void;
  /**
   * Binds a frame callback to the open navigation gesture. A key pressed while the right button
   * already looks around has only a short automatic input gesture of its own; a frame loop bound
   * to that one stops running once it completes. Bound here, the loop lives as long as the shared
   * batch. With no navigation gesture open it binds to the current input like before.
   */
  bindSceneNavGestureCallback: <T extends unknown[]>(action: (...args: T) => void) => (...args: T) => void;
}

/**
 * One history batch and one staged camera pose for overlapping scene-navigation gestures: the
 * right-button look while WASD moves, a wheel dolly during a drag. Each gesture kind ends by its
 * label; when the last one ends, the batch closes and the staged pose keeps showing until a quiet
 * pause writes it (sceneCameraNavCommit): the release itself writes nothing, so the last frame of
 * the drive shows at once. A gesture within the pause continues the pose; the whole navigation is
 * one undo step and one saved revision.
 */
export function usePreviewSceneNavHistory(editCameraModeActive: boolean): PreviewSceneNavHistory {
  const openKindsRef = useRef(new Set<string>());
  const gestureRunnerRef = useRef<GestureRunner | null>(null);
  const firstKindRef = useRef<string | null>(null);

  const startSceneNavHistoryBatch = useCallback((label: string) => {
    if (editCameraModeActive) return;
    const kinds = openKindsRef.current;
    const first = kinds.size === 0;
    kinds.add(label);
    if (!first) return;
    firstKindRef.current = label;
    holdSceneCameraNavCommit();
    startBatch(label);
    beginSceneCameraNavGesture();
    // The gesture ends often from another event (key-up on the preview after the first key went
    // to the timeline). The bound runner closes the batch inside this gesture; a pose staged at an
    // earlier clip time during it (playhead moved) was written into it.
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
    // Without a project session the legacy history would record the empty gesture batch and the
    // pause write as two undo steps; there the pose is written into the batch as before.
    const deferWrite = getEditorRepositorySession() !== null;
    let finished = false;
    const finish = () => {
      finished = true;
      endSceneCameraNavGesture({ flush: !deferWrite });
      endBatch();
    };
    if (runner) runner(finish);
    // A gesture the editor already cancelled (window blur, project switch) skips the runner;
    // staging still ends.
    if (!finished) finish();
    if (deferWrite) scheduleSceneCameraNavCommit(firstKindRef.current ?? label ?? 'Scene navigation');
  }, []);

  const bindSceneNavGestureCallback = useCallback(<T extends unknown[]>(action: (...args: T) => void) => {
    const runner = gestureRunnerRef.current;
    if (!runner) return bindEditorGestureCallback(action);
    return (...args: T) => runner(() => action(...args));
  }, []);

  return { startSceneNavHistoryBatch, endSceneNavHistoryBatch, bindSceneNavGestureCallback };
}
