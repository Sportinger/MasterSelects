import { msg } from '../i18n';
import { Logger } from './logger';
import {
  beginEditorGesture,
  finishEditorGesture,
  runEditorGesture,
} from './project/repository/transaction/editorGestureOwnership';
import { getEditorRepositorySession } from './project/repository/transaction/editorMutationRuntime';
import {
  flushSceneCameraNavDrafts,
  hasSceneCameraNavDrafts,
  isSceneCameraNavGestureActive,
} from './sceneCameraNavDraft';
import { endBatch, startBatch } from '../stores/historyStore';

const log = Logger.create('SceneCameraNavCommit');

/**
 * Writes the staged scene-camera pose (see sceneCameraNavDraft) to the store in a quiet pause
 * after navigation, not at the release of every key or button.
 *
 * Writing the pose re-renders the editor (timeline, properties, previews), saves a revision and
 * lets the 3D planes render their compositions again. Done at the release, that stalled a stage
 * scene for 200-350 ms, and the last steps of a drive showed only after the stall, as if the
 * picture kept moving. The pose now stays staged, and keeps showing, until navigation has paused
 * for SCENE_CAMERA_NAV_COMMIT_QUIET_MS; a navigation gesture that starts earlier continues it.
 * One navigation is one undo step and one saved revision.
 *
 * Any other input writes the pose first, before its own handlers run: a key, click or wheel
 * outside the 3D navigation of a preview (Undo, Play, an edit in the timeline or the properties),
 * and leaving or hiding the window.
 */
export const SCENE_CAMERA_NAV_COMMIT_QUIET_MS = 400;

const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
const SCENE_OBJECT_SELECTOR = [
  '.preview-scene-object-handle',
  '.preview-scene-gizmo-axis',
  '.preview-scene-gizmo-rotate',
  '.preview-scene-gizmo-toolbar',
  '.preview-fps-touch-controls',
].join(',');
const CONTROL_SELECTOR = 'button, input, select, textarea, a, [role="button"], [role="menu"], [role="menuitem"], [contenteditable="true"]';
const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const;

let timer: ReturnType<typeof setTimeout> | null = null;
let pendingLabel: string | null = null;
let listening = false;

function isTextEntry(target: Element | null): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || (target instanceof HTMLElement && target.isContentEditable);
}

function isPreviewHovered(): boolean {
  if (typeof document === 'undefined') return false;
  return [...document.querySelectorAll('.preview-container')].some((element) => element.matches(':hover'));
}

/**
 * True for input that may continue 3D navigation in a preview and so keeps the staged pose open:
 * a move key (WASD/QE) in or over a preview, a click or wheel on its canvas outside the object
 * badges, gizmos and controls. Everything else writes the pose before it runs.
 */
export function isSceneNavContinuationInput(event: Event, previewHovered: () => boolean = isPreviewHovered): boolean {
  const target = event.target instanceof Element ? event.target : null;
  if (event.type === 'keydown') {
    const key = event as KeyboardEvent;
    if (!MOVE_CODES.has(key.code) || key.ctrlKey || key.metaKey || key.altKey || isTextEntry(target)) return false;
    return Boolean(target?.closest('.preview-container')) || previewHovered();
  }
  if (!target?.closest('.preview-canvas-wrapper')) return false;
  return !target.closest(SCENE_OBJECT_SELECTOR) && !target.closest(CONTROL_SELECTOR);
}

function clearTimer(): void {
  if (timer === null) return;
  clearTimeout(timer);
  timer = null;
}

function handleInput(event: Event): void {
  if (!hasSceneCameraNavDrafts()) {
    stopListening();
    return;
  }
  if (!isSceneNavContinuationInput(event)) commitStagedSceneCameraNav();
}

function handleLeave(): void {
  commitStagedSceneCameraNav();
}

function handleVisibility(): void {
  if (document.visibilityState === 'hidden') commitStagedSceneCameraNav();
}

function startListening(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  for (const type of INPUT_EVENTS) window.addEventListener(type, handleInput, { capture: true, passive: true });
  window.addEventListener('blur', handleLeave);
  window.addEventListener('pagehide', handleLeave);
  document.addEventListener('visibilitychange', handleVisibility);
}

function stopListening(): void {
  if (!listening || typeof window === 'undefined') return;
  listening = false;
  for (const type of INPUT_EVENTS) window.removeEventListener(type, handleInput, { capture: true });
  window.removeEventListener('blur', handleLeave);
  window.removeEventListener('pagehide', handleLeave);
  document.removeEventListener('visibilitychange', handleVisibility);
}

/** Runs the write as one undo step and one saved revision, outside any input gesture. */
function runAsOneHistoryStep(label: string, action: () => void): void {
  if (!getEditorRepositorySession()) {
    startBatch(label);
    try {
      action();
    } finally {
      endBatch();
    }
    return;
  }
  // Explicit: a pause write never joins whatever input gesture happens to be running.
  const gesture = beginEditorGesture(label, { explicit: true });
  if (gesture.batchId === null) {
    action();
    return;
  }
  let completed = false;
  try {
    runEditorGesture(gesture.batchId, action);
    completed = true;
  } finally {
    finishEditorGesture(gesture.batchId, !completed);
  }
}

/**
 * Called when the last navigation gesture ends: writes the staged pose after a quiet pause. The
 * label of the first gesture since the last write names the undo step.
 */
export function scheduleSceneCameraNavCommit(label: string, quietMs = SCENE_CAMERA_NAV_COMMIT_QUIET_MS): void {
  clearTimer();
  if (!hasSceneCameraNavDrafts()) {
    pendingLabel = null;
    stopListening();
    return;
  }
  pendingLabel ??= label;
  timer = setTimeout(() => {
    timer = null;
    commitStagedSceneCameraNav();
  }, quietMs);
  startListening();
}

/** A navigation gesture starts: it continues the staged pose instead of the pause writing it. */
export function holdSceneCameraNavCommit(): void {
  clearTimer();
}

/** True while a staged pose waits for its pause write. */
export function isSceneCameraNavCommitPending(): boolean {
  return pendingLabel !== null && hasSceneCameraNavDrafts();
}

/**
 * Writes the staged pose now (pause over, other input, leaving the window, a direct camera
 * write). A running navigation gesture writes it at its own end instead.
 */
export function commitStagedSceneCameraNav(): void {
  clearTimer();
  if (isSceneCameraNavGestureActive()) return;
  const label = pendingLabel ?? msg('Scene navigation');
  pendingLabel = null;
  stopListening();
  if (!hasSceneCameraNavDrafts()) return;
  try {
    runAsOneHistoryStep(label, flushSceneCameraNavDrafts);
  } catch (error) {
    log.warn('Writing the navigated camera pose failed', error);
  }
}

/** Drops the pending pause write (tests). Staged poses stay with sceneCameraNavDraft. */
export function resetSceneCameraNavCommitForTests(): void {
  clearTimer();
  pendingLabel = null;
  stopListening();
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => commitStagedSceneCameraNav());
}
