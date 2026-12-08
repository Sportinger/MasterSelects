// Projector track: everything on the track (video, text, 3D text, meshes, compositions) is composed into one
// picture, and that picture is the projector. Between clips the projector shows black and the room light fades up.
import type { Layer } from '../../types/layers';
import type { TrackProjectorSettings } from '../../types/trackProjector';
import { getProjectionPictureSize } from '../../engine/native3d/projector/projectionPicture';

const FADE_SECONDS = 0.5;

interface ClipSpan { trackId: string; startTime: number; duration: number }
interface ProjectorTrack { id: string; name: string; projector?: TrackProjectorSettings }

export interface ProjectorTrackFrame {
  compositionId: string;
  time: number;
  frameRate?: number;
  clips: readonly ClipSpan[];
}

/** 0 while a clip plays, rising to 1 within half a second of a gap and back before the next clip. */
export function projectorGapAmount(trackId: string, clips: readonly ClipSpan[], time: number): number {
  let distance = Infinity;
  for (const clip of clips) {
    if (clip.trackId !== trackId) continue;
    const end = clip.startTime + clip.duration;
    if (time >= clip.startTime && time < end) return 0;
    distance = Math.min(distance, time < clip.startTime ? clip.startTime - time : time - end);
  }
  const x = Math.min(1, distance / FADE_SECONDS);
  return x * x * (3 - 2 * x);
}

const projectorEffectOf = (layer: Layer) => layer.effects?.find(effect => effect.enabled && effect.type === 'projector-light');

/** The one 3D projector layer that stands for a projector track at this frame. */
export function buildProjectorTrackLayer(track: ProjectorTrack & { projector: TrackProjectorSettings }, content: readonly Layer[], frame: ProjectorTrackFrame): Layer {
  const { gapLight, ...settings } = track.projector;
  // A clip with its own Projector effect keeps that effect's (keyframed) settings.
  const own = content.map(projectorEffectOf).find(effect => effect !== undefined);
  const params: Record<string, unknown> = { ...settings, ...own?.params };
  const roomLight = Number(params.roomLight) || 0;
  const gap = projectorGapAmount(track.id, frame.clips, frame.time);
  const [width, height] = getProjectionPictureSize();
  const id = `${frame.compositionId}_projector_${track.id}`;
  return {
    id, name: track.name, visible: true, opacity: 1, blendMode: 'normal', is3D: true,
    position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0 },
    effects: [{ id: `${id}_light`, name: 'Projector', type: 'projector-light', enabled: true,
      params: { ...params, roomLight: roomLight + (gapLight - roomLight) * gap } as Layer['effects'][number]['params'] }],
    source: { type: 'image', mediaTime: frame.time, nestedComposition: {
      compositionId: id, width, height, frameRate: frame.frameRate ?? 30, currentTime: frame.time,
      // A clip that was a projector itself is now a flat part of the picture. 3D content keeps its own scene,
      // seen by the default camera: the cameras of the timeline film the room, not the picture.
      layers: content.map(layer => layer.is3D && projectorEffectOf(layer) ? { ...layer, is3D: false } : layer),
      sceneClips: [], sceneTracks: [],
    } },
  };
}

/**
 * Collects the layers of projector tracks while a builder walks its tracks: call `begin` for every visible
 * track before its layers are added, and `finish` after the last one.
 */
export class ProjectorTrackCollector {
  private readonly starts: { track: ProjectorTrack; index: number }[] = [];

  begin(track: ProjectorTrack, layers: readonly unknown[]): void { this.starts.push({ track, index: layers.length }); }

  finish<T>(layers: T[], frame: ProjectorTrackFrame): T[] {
    let end = layers.length;
    for (const { track, index } of this.starts.toReversed()) {
      if (track.projector) {
        const content = layers.slice(index, end) as unknown as Layer[];
        layers.splice(index, end - index, buildProjectorTrackLayer({ ...track, projector: track.projector }, content, frame) as unknown as T);
      }
      end = index;
    }
    return layers;
  }
}
