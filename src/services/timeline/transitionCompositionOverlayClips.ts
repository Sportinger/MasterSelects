import type { Keyframe } from '../../types/keyframes';
import type { SerializableClip, TimelineTrack, TransitionOverlayClipDefinition } from '../../types/timeline';
import type { TimelineTransition } from '../../types/timelineCore';
import type { TransitionPrimitive } from '../../transitions';
import { makeKeyframe } from './transitionCompositionKeyframes';

type OverlayPrimitive = Extract<TransitionPrimitive, { kind: 'overlay' }>;

/**
 * Layer x position that puts the overlay band (drawn in the middle of its
 * full-frame canvas) at `centerX` of the frame: 0 is the left edge, 1 the
 * right one. Layer positions count half frames.
 */
export function overlayCenterToLayerX(centerX: number): number {
  return (centerX - 0.5) * 2;
}

/**
 * Generated overlay clips (Film Burn, Light Sweep, Lens Flare, Chroma Leak):
 * a full-frame band canvas that slides across the frame and fades.
 *
 * `legacyKeyframes` are what materializer revisions before 4 stored: the band
 * center written straight into position.x, which put it half a frame off and
 * showed the canvas edge as a hard line. A template upgrade replaces those.
 */
export function buildOverlayClips(input: {
  overlays: readonly OverlayPrimitive[];
  transition: TimelineTransition;
  duration: number;
  resolveColor: (color: string, colorParam: string | undefined) => string;
}): { tracks: TimelineTrack[]; clips: SerializableClip[]; legacyKeyframes: Map<string, Keyframe[]> } {
  const { overlays, transition, duration, resolveColor } = input;
  const tracks = overlays.map((_, index): TimelineTrack => ({
    id: `transition-comp-track:${transition.id}:overlay:${index}`,
    name: 'Overlay',
    type: 'video',
    height: 72,
    muted: false,
    visible: true,
    solo: false,
  }));
  const legacyKeyframes = new Map<string, Keyframe[]>();
  const clips = overlays.map((overlay, index): SerializableClip => {
    const clipId = `transition-comp:${transition.id}:overlay:${index}`;
    const start = (overlay.startProgress ?? 0) * duration;
    const end = (overlay.endProgress ?? 1) * duration;
    const curve = overlay.curve ?? 'linear';
    const definition: TransitionOverlayClipDefinition = {
      pattern: overlay.overlay,
      color: resolveColor(overlay.color, overlay.colorParam),
      widthRatio: overlay.width ?? 0.32,
      softness: overlay.softness ?? 0.42,
      angle: overlay.angle ?? 0,
    };
    const opacityKeyframes = overlay.opacity ? [
      makeKeyframe(clipId, 'opacity', start, overlay.opacity.from, curve),
      makeKeyframe(clipId, 'opacity', end, overlay.opacity.to, curve),
    ] : [];
    const positionKeyframes = (toLayerX: (centerX: number) => number) => overlay.centerX ? [
      makeKeyframe(clipId, 'position.x', start, toLayerX(overlay.centerX.from), curve),
      makeKeyframe(clipId, 'position.x', end, toLayerX(overlay.centerX.to), curve),
    ] : [];
    legacyKeyframes.set(clipId, [...opacityKeyframes, ...positionKeyframes((centerX) => centerX)]);
    return {
      id: clipId,
      trackId: tracks[index].id,
      name: 'Transition Overlay',
      mediaFileId: '',
      startTime: 0,
      duration,
      inPoint: 0,
      outPoint: duration,
      sourceType: 'transition-overlay',
      naturalDuration: duration,
      transitionOverlay: definition,
      transform: {
        opacity: overlay.opacity?.from ?? 1,
        blendMode: (overlay.blendMode ?? 'screen') as SerializableClip['transform']['blendMode'],
        position: { x: overlay.centerX ? overlayCenterToLayerX(overlay.centerX.from) : 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
      },
      effects: [],
      keyframes: [...opacityKeyframes, ...positionKeyframes(overlayCenterToLayerX)],
    };
  });
  return { tracks, clips, legacyKeyframes };
}
