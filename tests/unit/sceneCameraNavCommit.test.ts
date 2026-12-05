import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const history = vi.hoisted(() => ({ startBatch: vi.fn(), endBatch: vi.fn() }));
vi.mock('../../src/stores/historyStore', () => history);
const session = vi.hoisted(() => ({ current: null as object | null }));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({
  getEditorRepositorySession: () => session.current,
}));
const gestures = vi.hoisted(() => ({
  beginEditorGesture: vi.fn((_label: string, _options?: { explicit?: boolean }) => ({ batchId: 'pause-write' })),
  runEditorGesture: vi.fn((_id: string, action: () => void) => action()),
  finishEditorGesture: vi.fn(),
}));
vi.mock('../../src/services/project/repository/transaction/editorGestureOwnership', () => gestures);

import {
  commitStagedSceneCameraNav,
  holdSceneCameraNavCommit,
  isSceneCameraNavCommitPending,
  isSceneNavContinuationInput,
  resetSceneCameraNavCommitForTests,
  scheduleSceneCameraNavCommit,
  SCENE_CAMERA_NAV_COMMIT_QUIET_MS,
} from '../../src/services/sceneCameraNavCommit';
import {
  beginSceneCameraNavGesture,
  endSceneCameraNavGesture,
  getSceneCameraNavDraft,
  resetSceneCameraNavDraftsForTests,
  stageSceneCameraNavDraft,
} from '../../src/services/sceneCameraNavDraft';

function previewDom() {
  const preview = document.createElement('div');
  preview.className = 'preview-container';
  const wrapper = document.createElement('div');
  wrapper.className = 'preview-canvas-wrapper';
  const canvas = document.createElement('canvas');
  const badge = document.createElement('div');
  badge.className = 'preview-scene-object-handle';
  const button = document.createElement('button');
  wrapper.append(canvas, badge, button);
  preview.append(wrapper);
  const timeline = document.createElement('div');
  const field = document.createElement('input');
  document.body.append(preview, timeline, field);
  return { preview, canvas, badge, button, timeline, field };
}

function key(target: Element, code: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

function pointer(target: Element, type = 'pointerdown') {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

/** Stages a pose the way a finished navigation gesture leaves it. */
function stageNavigatedPose(commit = vi.fn()) {
  beginSceneCameraNavGesture();
  stageSceneCameraNavDraft('cam', 2, { positionZ: -4 }, commit);
  endSceneCameraNavGesture({ flush: false });
  return commit;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  resetSceneCameraNavCommitForTests();
  resetSceneCameraNavDraftsForTests();
  vi.useRealTimers();
  vi.clearAllMocks();
  session.current = null;
  document.body.replaceChildren();
});

describe('which input continues scene navigation', () => {
  it('keeps move keys in or over a preview and canvas presses, everything else writes first', () => {
    const dom = previewDom();
    const notHovered = () => false;

    expect(isSceneNavContinuationInput(key(dom.canvas, 'KeyW'), notHovered)).toBe(true);
    expect(isSceneNavContinuationInput(key(dom.timeline, 'KeyE'), () => true)).toBe(true);
    expect(isSceneNavContinuationInput(key(dom.timeline, 'KeyW'), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(key(dom.canvas, 'KeyZ', { ctrlKey: true }), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(key(dom.canvas, 'KeyW', { ctrlKey: true }), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(key(dom.canvas, 'Space'), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(key(dom.field, 'KeyW'), () => true)).toBe(false);

    expect(isSceneNavContinuationInput(pointer(dom.canvas), notHovered)).toBe(true);
    expect(isSceneNavContinuationInput(pointer(dom.canvas, 'wheel'), notHovered)).toBe(true);
    expect(isSceneNavContinuationInput(pointer(dom.badge), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(pointer(dom.button), notHovered)).toBe(false);
    expect(isSceneNavContinuationInput(pointer(dom.timeline), notHovered)).toBe(false);
  });
});

describe('writing the navigated camera pose in a quiet pause', () => {
  it('writes the staged pose once after the pause, as one history step', () => {
    const commit = stageNavigatedPose(vi.fn(() => {
      expect(history.startBatch).toHaveBeenCalledWith('Scene move');
      expect(history.endBatch).not.toHaveBeenCalled();
    }));
    scheduleSceneCameraNavCommit('Scene move');
    expect(isSceneCameraNavCommitPending()).toBe(true);

    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    expect(getSceneCameraNavDraft('cam', 2)).toEqual({ positionZ: -4 });

    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledWith('cam', { positionZ: -4 }, 2);
    expect(history.endBatch).toHaveBeenCalledOnce();
    expect(getSceneCameraNavDraft('cam', 2)).toBeNull();
    expect(isSceneCameraNavCommitPending()).toBe(false);
  });

  it('lets a navigation within the pause continue the pose under the first label', () => {
    const commit = stageNavigatedPose();
    scheduleSceneCameraNavCommit('Scene orbit');
    vi.advanceTimersByTime(200);

    holdSceneCameraNavCommit();
    beginSceneCameraNavGesture();
    stageSceneCameraNavDraft('cam', 2, { rotationY: 15 }, commit);
    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS * 2);
    expect(commit).not.toHaveBeenCalled();
    // A write requested while a gesture runs waits for that gesture's own end.
    commitStagedSceneCameraNav();
    expect(commit).not.toHaveBeenCalled();
    endSceneCameraNavGesture({ flush: false });

    scheduleSceneCameraNavCommit('Scene look');
    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS);
    expect(commit).toHaveBeenCalledOnce();
    expect(commit.mock.calls[0][1]).toEqual({ positionZ: -4, rotationY: 15 });
    expect(history.startBatch).toHaveBeenCalledOnce();
    expect(history.startBatch).toHaveBeenCalledWith('Scene orbit');
  });

  it('writes before other input runs and keeps waiting through navigation input', () => {
    const dom = previewDom();
    const commit = stageNavigatedPose();
    scheduleSceneCameraNavCommit('Scene move');

    window.dispatchEvent(key(dom.canvas, 'KeyW'));
    dom.canvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(commit).not.toHaveBeenCalled();

    let writtenBeforeUndo = false;
    const undoHandler = () => { writtenBeforeUndo = commit.mock.calls.length === 1; };
    window.addEventListener('keydown', undoHandler);
    dom.timeline.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, bubbles: true }));
    window.removeEventListener('keydown', undoHandler);
    expect(writtenBeforeUndo).toBe(true);

    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('writes when the window loses focus', () => {
    const commit = stageNavigatedPose();
    scheduleSceneCameraNavCommit('Scene move');
    window.dispatchEvent(new Event('blur'));
    expect(commit).toHaveBeenCalledOnce();
  });

  it('uses its own explicit editor gesture with a project session', () => {
    session.current = {};
    const commit = stageNavigatedPose(vi.fn(() => {
      expect(gestures.finishEditorGesture).not.toHaveBeenCalled();
    }));
    scheduleSceneCameraNavCommit('Scene pan');
    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS);

    expect(commit).toHaveBeenCalledOnce();
    expect(gestures.beginEditorGesture).toHaveBeenCalledWith('Scene pan', { explicit: true });
    expect(gestures.runEditorGesture).toHaveBeenCalledWith('pause-write', expect.any(Function));
    expect(gestures.finishEditorGesture).toHaveBeenCalledWith('pause-write', false);
    expect(history.startBatch).not.toHaveBeenCalled();
  });

  it('does nothing without a staged pose', () => {
    scheduleSceneCameraNavCommit('Scene move');
    expect(isSceneCameraNavCommitPending()).toBe(false);
    vi.advanceTimersByTime(SCENE_CAMERA_NAV_COMMIT_QUIET_MS);
    expect(history.startBatch).not.toHaveBeenCalled();
  });
});
