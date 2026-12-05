import type { ClipTransform } from '../types/timelineCore';

/**
 * Live camera pose of a running scene-navigation gesture (orbit, pan, look, WASD, wheel dolly).
 *
 * Writing every pointer sample into the timeline store re-rendered the editor (Preview,
 * Timeline, Properties) and saved a revision per sample: on a full stage scene the camera
 * lagged 75-170 ms behind the pointer. While a gesture runs, the pose lives here instead.
 * Camera resolution for rendering and the scene overlay reads it (`getInterpolatedTransform`,
 * `resolveSceneClipTransform`), and the store receives the final pose once when the gesture
 * ends: one undo step, one saved revision.
 *
 * A draft of a keyed camera belongs to one clip-local time. Resolving the clip at another time
 * ignores it, so a playhead move during a gesture never smears the pose across keyframes. A
 * camera without keyframes has one pose for the whole clip: its draft has no time
 * (`clipLocalTime` null) and applies at every time. During playback the playhead moves every
 * frame; a timed draft would be committed with every sample and the camera would jump back to
 * the stored pose between samples.
 *
 * A keyed camera (or one whose pose is being recorded) keeps timed drafts during playback too:
 * each sample is a pose at its playhead time, and a sample at a new time writes the previous one
 * as keyframes there, as navigation did before poses were staged (camera recording). A timeless
 * draft would show one pose over the whole animation in the preview and then land as a single
 * keyframe at whatever time the pause write happens to run.
 */
export interface SceneCameraNavDraftValues {
  positionX?: number;
  positionY?: number;
  positionZ?: number;
  rotationX?: number;
  rotationY?: number;
}

export type SceneCameraNavDraftCommit = (
  clipId: string,
  values: SceneCameraNavDraftValues,
  clipLocalTime: number | null,
) => void;

interface SceneCameraNavDraft {
  /** null: the pose holds at every clip time (camera without keyframes). */
  clipLocalTime: number | null;
  values: SceneCameraNavDraftValues;
  commit: SceneCameraNavDraftCommit;
}

const TIME_EPSILON = 1e-6;
const drafts = new Map<string, SceneCameraNavDraft>();
const listeners = new Set<() => void>();
let gestureActive = false;
let revision = 0;
let notifyScheduled = false;

function notifyListeners(): void {
  notifyScheduled = false;
  for (const listener of [...listeners]) listener();
}

/** Listeners hear at most one notification per animation frame. */
function scheduleNotify(): void {
  if (notifyScheduled || listeners.size === 0) return;
  notifyScheduled = true;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(notifyListeners);
  else setTimeout(notifyListeners, 0);
}

function definedValues(values: SceneCameraNavDraftValues): SceneCameraNavDraftValues {
  const result: SceneCameraNavDraftValues = {};
  if (values.positionX !== undefined) result.positionX = values.positionX;
  if (values.positionY !== undefined) result.positionY = values.positionY;
  if (values.positionZ !== undefined) result.positionZ = values.positionZ;
  if (values.rotationX !== undefined) result.rotationX = values.rotationX;
  if (values.rotationY !== undefined) result.rotationY = values.rotationY;
  return result;
}

function commitDraft(clipId: string, draft: SceneCameraNavDraft): void {
  // Removed first: the commit and everything it triggers read the stored pose.
  drafts.delete(clipId);
  revision += 1;
  draft.commit(clipId, draft.values, draft.clipLocalTime);
}

/** Starts staging camera navigation samples instead of writing them to the store. */
export function beginSceneCameraNavGesture(): void {
  gestureActive = true;
}

export function isSceneCameraNavGestureActive(): boolean {
  return gestureActive;
}

/**
 * Ends the gesture and writes every staged pose through its commit. With `flush: false` the
 * poses stay staged (and keep showing) until flushSceneCameraNavDrafts writes them; see
 * sceneCameraNavCommit, which writes them in a quiet pause after the gesture.
 */
export function endSceneCameraNavGesture(options: { flush?: boolean } = {}): void {
  gestureActive = false;
  if (options.flush !== false) flushSceneCameraNavDrafts();
}

/** True while a pose is staged and not yet written to the store. */
export function hasSceneCameraNavDrafts(): boolean {
  return drafts.size > 0;
}

/** Writes every staged pose through its commit, keeping the gesture state. */
export function flushSceneCameraNavDrafts(): void {
  if (drafts.size === 0) return;
  for (const [clipId, draft] of [...drafts]) commitDraft(clipId, draft);
  scheduleNotify();
}

function isSameDraftTime(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) <= TIME_EPSILON;
}

/**
 * Stages a navigation sample. Values merge with the clip's staged pose; a sample at another
 * clip-local time first commits the pose staged at the earlier time. Pass null as time for a
 * camera without keyframes: its pose holds at every time.
 */
export function stageSceneCameraNavDraft(
  clipId: string,
  clipLocalTime: number | null,
  values: SceneCameraNavDraftValues,
  commit: SceneCameraNavDraftCommit,
): void {
  const previous = drafts.get(clipId);
  const sameTime = previous !== undefined && isSameDraftTime(previous.clipLocalTime, clipLocalTime);
  if (previous && !sameTime) commitDraft(clipId, previous);
  drafts.set(clipId, {
    clipLocalTime,
    values: { ...(sameTime ? previous.values : {}), ...definedValues(values) },
    commit,
  });
  revision += 1;
  scheduleNotify();
}

/** The staged pose of a clip at this clip-local time, or null. A draft without time applies at every time. */
export function getSceneCameraNavDraft(clipId: string, clipLocalTime: number): SceneCameraNavDraftValues | null {
  if (drafts.size === 0) return null;
  const draft = drafts.get(clipId);
  if (!draft) return null;
  if (draft.clipLocalTime === null) return draft.values;
  if (!Number.isFinite(clipLocalTime) || Math.abs(draft.clipLocalTime - clipLocalTime) > TIME_EPSILON) return null;
  return draft.values;
}

/** Returns the transform with the staged pose applied, or the same object without a draft. */
export function applySceneCameraNavDraftToTransform(
  clipId: string,
  clipLocalTime: number,
  transform: ClipTransform,
): ClipTransform {
  const values = getSceneCameraNavDraft(clipId, clipLocalTime);
  if (!values) return transform;
  return {
    ...transform,
    position: {
      x: values.positionX ?? transform.position.x,
      y: values.positionY ?? transform.position.y,
      z: values.positionZ ?? transform.position.z,
    },
    rotation: {
      x: values.rotationX ?? transform.rotation.x,
      y: values.rotationY ?? transform.rotation.y,
      z: transform.rotation.z,
    },
  };
}

/** Changes whenever a staged pose changes or is committed. */
export function getSceneCameraNavDraftRevision(): number {
  return revision;
}

export function subscribeSceneCameraNavDraft(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drops staged poses without committing them (tests, teardown). */
export function resetSceneCameraNavDraftsForTests(): void {
  drafts.clear();
  gestureActive = false;
  notifyScheduled = false;
  revision += 1;
}
