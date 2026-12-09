// createClip: one tool for every clip kind an agent builds a scene from. Text, solid, shape and video
// use their existing creators; camera, light and model go through the store like the media panel does.
// properties are then set with setClipProperties; if any is refused, the whole call fails and its
// agent transaction removes the new clip again, so nothing half-made stays on the timeline.
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import type { MeshPrimitiveType } from '../../../stores/mediaStore/types';
import type { ToolResult } from '../types';
import { handleCreateTextClip } from './text';
import { handleCreateSolidClip } from './generatedClips';
import { handleCreateMotionShapeClip } from './motionDesign';
import { handleAddClipSegment, findOverlappingClip } from './clips/addSegment';
import { describeClipKind, setClipPropertiesNow } from './clipProperties';
import { captureToolTransaction } from '../toolTransaction';

export const CREATE_CLIP_TYPES = ['camera', 'light', 'model', 'shape', 'solid', 'text', 'video'] as const;
type CreateClipType = typeof CREATE_CLIP_TYPES[number];
const MESH_TYPES: readonly MeshPrimitiveType[] = ['cube', 'sphere', 'plane', 'cylinder', 'torus', 'cone'];
const DEFAULT_DURATION = 5;

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

/** A free, unlocked video track for [start, end): the requested one, else the first free one, else a new one. */
function resolveSceneTrack(timeline: TimelineState, requested: unknown, start: number, end: number): { trackId: string } | { error: string } {
  if (requested !== undefined && requested !== null) {
    const track = timeline.tracks.find((candidate) => candidate.id === requested);
    if (!track) return { error: `Track not found: ${String(requested)}` };
    if (track.type !== 'video') return { error: `Track ${track.id} is a ${track.type} track; camera, light and model clips go on video tracks.` };
    if (track.locked) return { error: `Track ${track.id} is locked.` };
    const busy = findOverlappingClip(timeline.clips, track.id, start, end);
    if (busy) return { error: `Track ${track.id} is not free from ${start}s to ${end}s: clip ${busy.id} is there. Leave trackId out to use a free track.` };
    return { trackId: track.id };
  }
  const free = timeline.tracks.find((track) => track.type === 'video' && !track.locked
    && !findOverlappingClip(timeline.clips, track.id, start, end));
  return { trackId: free?.id ?? timeline.addTrack('video') };
}

function numberArg(args: Record<string, unknown>, key: string): number | undefined | string {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : `${key} must be a finite number.`;
}

async function createSceneObject(
  type: 'camera' | 'light' | 'model',
  args: Record<string, unknown>,
  start: number,
  duration: number,
): Promise<{ clipId: string } | { error: string }> {
  const meshType = (args.meshType ?? 'cube') as MeshPrimitiveType;
  if (type === 'model' && !MESH_TYPES.includes(meshType)) {
    return { error: `meshType must be one of: ${MESH_TYPES.join(', ')}. Imported 3D files come in through importLocalFiles and the media pool.` };
  }
  const timeline = useTimelineStore.getState();
  const track = resolveSceneTrack(timeline, args.trackId, start, start + duration);
  if ('error' in track) return track;
  // Timeline clips only, like the photogrammetry camera path: no extra media pool item per created object.
  const store = useTimelineStore.getState();
  const clipId = type === 'camera'
    ? store.addCameraClip(track.trackId, start, duration, true)
    : type === 'light'
      ? store.addLightClip(track.trackId, start, duration, true)
      : store.addMeshClip(track.trackId, start, meshType, duration, true);
  return clipId ? { clipId } : { error: `The timeline refused the ${type} clip on track ${track.trackId}.` };
}

async function createWithExistingTool(
  type: 'shape' | 'solid' | 'text' | 'video',
  args: Record<string, unknown>,
  start: number,
  duration: number | undefined,
): Promise<{ clipId: string } | { error: string }> {
  const before = new Set(useTimelineStore.getState().clips.map((clip) => clip.id));
  let result: ToolResult;
  if (type === 'text') {
    if (typeof args.text !== 'string' || !args.text) return { error: 'type text needs text.' };
    result = await handleCreateTextClip({ text: args.text, trackId: args.trackId, startTime: start, duration: duration ?? DEFAULT_DURATION }, useTimelineStore.getState());
  } else if (type === 'solid') {
    result = await handleCreateSolidClip({ trackId: args.trackId, start, duration: duration ?? DEFAULT_DURATION, color: args.color, name: args.name });
  } else if (type === 'shape') {
    result = await handleCreateMotionShapeClip({
      trackId: args.trackId, startTime: start, duration: duration ?? DEFAULT_DURATION, name: args.name,
      primitive: args.primitive, width: args.width, height: args.height,
    }, useTimelineStore.getState());
  } else {
    const media = useMediaStore.getState().files.find((file) => file.id === args.mediaFileId);
    if (!media) return { error: `type video needs mediaFileId of a media pool file (getMediaItems); not found: ${String(args.mediaFileId)}` };
    const inPoint = typeof args.inPoint === 'number' ? args.inPoint : 0;
    const available = (media.duration ?? DEFAULT_DURATION) - inPoint;
    if (duration !== undefined && duration > available + 1e-6) {
      return { error: `The media has ${Math.max(0, available).toFixed(3)}s from inPoint ${inPoint}s; duration ${duration}s is longer.` };
    }
    result = await handleAddClipSegment({
      mediaFileId: media.id, trackId: args.trackId ?? null, startTime: start, inPoint, outPoint: inPoint + (duration ?? available),
    });
  }
  if (!result.success) return { error: result.error ?? `The ${type} clip was not created.` };
  const created = useTimelineStore.getState().clips.filter((clip) => !before.has(clip.id));
  const main = created.find((clip) => clip.source?.type !== 'audio') ?? created[0];
  return main ? { clipId: main.id } : { error: `The ${type} tool reported success but no new clip is on the timeline.` };
}

export async function handleCreateClip(args: Record<string, unknown>): Promise<ToolResult> {
  const type = args.type as CreateClipType;
  if (!CREATE_CLIP_TYPES.includes(type)) {
    return { success: false, error: `type must be one of: ${CREATE_CLIP_TYPES.join(', ')}.` };
  }
  const startArg = numberArg(args, 'startTime');
  const durationArg = numberArg(args, 'duration');
  if (typeof startArg === 'string') return { success: false, error: startArg };
  if (typeof durationArg === 'string') return { success: false, error: durationArg };
  if (durationArg !== undefined && durationArg <= 0) return { success: false, error: 'duration must be greater than 0.' };
  if (startArg !== undefined && startArg < 0) return { success: false, error: 'startTime must be 0 or later.' };
  const properties = args.properties;
  if (properties !== undefined && (typeof properties !== 'object' || properties === null || Array.isArray(properties))) {
    return { success: false, error: 'properties must map property paths to values, as describeClip lists them.' };
  }
  const start = startArg ?? useTimelineStore.getState().playheadPosition;
  // Writes after the creator's await must join this tool's transaction, or the project repository refuses them
  // (the new clip belongs to the tool's open transaction) and a refused property could not roll the clip back.
  const transaction = captureToolTransaction('createClip');

  const created = type === 'camera' || type === 'light' || type === 'model'
    ? await createSceneObject(type, args, start, durationArg ?? DEFAULT_DURATION)
    : await createWithExistingTool(type, args, start, durationArg);
  if ('error' in created) return { success: false, error: created.error };

  if (typeof args.name === 'string' && args.name.trim()) {
    const name = args.name.trim();
    transaction.run(() => useTimelineStore.getState().updateClip(created.clipId, { name }));
  }
  let changed: unknown;
  if (properties && Object.keys(properties).length > 0) {
    const set = transaction.run(() => setClipPropertiesNow({ clipId: created.clipId, values: properties }));
    if (!set.success) {
      return { success: false, error: `The ${type} clip was not kept: ${set.error}`, data: set.data };
    }
    changed = (set.data as { changed?: unknown }).changed;
  }
  const clip = useTimelineStore.getState().clips.find((candidate) => candidate.id === created.clipId);
  return {
    success: true,
    data: {
      clipId: created.clipId,
      kind: clip ? describeClipKind(clip) : type,
      trackId: clip?.trackId,
      startTime: clip?.startTime,
      duration: clip?.duration,
      name: clip?.name,
      ...(changed ? { properties: changed } : {}),
      next: 'describeClip lists every property of the new clip; setKeyframes animates them.',
    },
  };
}
