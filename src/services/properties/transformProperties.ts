
import { msg } from '../../i18n';
import type { TimelineClip } from '../../types/timeline';
import { BLEND_MODES, type BlendMode } from '../../types/blendMode';
import type {
  PropertyAuthoringMetadata,
  PropertyDescriptor,
} from '../../types/propertyRegistry';
import type { PropertyRegistry } from './PropertyRegistry';
import { CLIP_SPEED_MIN_MULTIPLIER } from '../../stores/timeline/helpers/linkedClipSpeed';

type TransformPatch = Omit<Partial<TimelineClip['transform']>, 'position' | 'anchor' | 'scale' | 'rotation'> & {
  position?: Partial<TimelineClip['transform']['position']>;
  anchor?: Partial<NonNullable<TimelineClip['transform']['anchor']>>;
  scale?: Partial<TimelineClip['transform']['scale']>;
  rotation?: Partial<TimelineClip['transform']['rotation']>;
};

function updateTransform(
  clip: TimelineClip,
  patch: TransformPatch,
): TimelineClip {
  return {
    ...clip,
    transform: {
      ...clip.transform,
      ...patch,
      position: patch.position ? { ...clip.transform.position, ...patch.position } : clip.transform.position,
      anchor: patch.anchor ? { ...(clip.transform.anchor ?? { x: 0, y: 0, z: 0 }), ...patch.anchor } : clip.transform.anchor,
      scale: patch.scale ? { ...clip.transform.scale, ...patch.scale } : clip.transform.scale,
      rotation: patch.rotation ? { ...clip.transform.rotation, ...patch.rotation } : clip.transform.rotation,
    },
  };
}

function createTransformDescriptor(
  path: string,
  label: string,
  defaultValue: number,
  read: (clip: TimelineClip) => number,
  write: (clip: TimelineClip, value: number) => TimelineClip,
  ui: NonNullable<PropertyDescriptor['ui']> = {},
  authoring?: PropertyAuthoringMetadata,
): PropertyDescriptor<number> {
  return {
    path,
    label,
    group: msg('Transform'),
    valueType: 'number',
    animatable: true,
    defaultValue,
    ui,
    authoring,
    read,
    write: (clip, value) => write(clip, value as number),
  };
}

export function registerTransformProperties(registry: PropertyRegistry): void {
  registry.registerMany([
    createTransformDescriptor(
      'opacity',
      msg('Opacity'),
      1,
      (clip) => clip.transform.opacity,
      (clip, value) => updateTransform(clip, { opacity: value }),
      { min: 0, max: 1, step: 0.01, aliases: ['alpha', 'transparency'] },
    ),
    {
      path: 'blendMode',
      label: msg('Blend Mode'),
      group: msg('Transform'),
      valueType: 'enum',
      animatable: false,
      defaultValue: 'normal',
      ui: {
        options: BLEND_MODES.map((value) => ({ value, label: value })),
        aliases: ['compositing mode'],
      },
      read: (clip) => clip.transform.blendMode,
      write: (clip, value) => updateTransform(clip, { blendMode: value as BlendMode }),
    },
    createTransformDescriptor(
      'position.x',
      msg('Position X'),
      0,
      (clip) => clip.transform.position.x,
      (clip, value) => updateTransform(clip, { position: { x: value } }),
      { step: 1, aliases: ['x'] },
      {
        axis: 'x',
        codec: 'transform-position',
      },
    ),
    createTransformDescriptor(
      'position.y',
      msg('Position Y'),
      0,
      (clip) => clip.transform.position.y,
      (clip, value) => updateTransform(clip, { position: { y: value } }),
      { step: 1, aliases: ['y'] },
      {
        axis: 'y',
        codec: 'transform-position',
      },
    ),
    createTransformDescriptor(
      'position.z',
      msg('Position Z'),
      0,
      (clip) => clip.transform.position.z,
      (clip, value) => updateTransform(clip, { position: { z: value } }),
      { step: 1, aliases: ['z', 'depth'] },
      {
        axis: 'z',
        codec: 'transform-position',
      },
    ),
    createTransformDescriptor(
      'anchor.x',
      msg('Anchor X'),
      0,
      (clip) => clip.transform.anchor?.x ?? 0,
      (clip, value) => updateTransform(clip, { anchor: { x: value } }),
      { step: 0.01, aliases: ['pivot x', 'origin x'] },
    ),
    createTransformDescriptor(
      'anchor.y',
      msg('Anchor Y'),
      0,
      (clip) => clip.transform.anchor?.y ?? 0,
      (clip, value) => updateTransform(clip, { anchor: { y: value } }),
      { step: 0.01, aliases: ['pivot y', 'origin y'] },
    ),
    createTransformDescriptor(
      'anchor.z',
      msg('Anchor Z'),
      0,
      (clip) => clip.transform.anchor?.z ?? 0,
      (clip, value) => updateTransform(clip, { anchor: { z: value } }),
      { step: 0.01, aliases: ['pivot z', 'origin z'] },
    ),
    createTransformDescriptor(
      'scale.all',
      msg('Scale'),
      1,
      (clip) => clip.transform.scale.all ?? 1,
      (clip, value) => updateTransform(clip, { scale: { all: value } }),
      { step: 0.01, aliases: ['size'] },
    ),
    createTransformDescriptor(
      'scale.x',
      msg('Scale X'),
      1,
      (clip) => clip.transform.scale.x,
      (clip, value) => updateTransform(clip, { scale: { x: value } }),
      { step: 0.01 },
    ),
    createTransformDescriptor(
      'scale.y',
      msg('Scale Y'),
      1,
      (clip) => clip.transform.scale.y,
      (clip, value) => updateTransform(clip, { scale: { y: value } }),
      { step: 0.01 },
    ),
    createTransformDescriptor(
      'scale.z',
      msg('Scale Z'),
      1,
      (clip) => clip.transform.scale.z ?? 1,
      (clip, value) => updateTransform(clip, { scale: { z: value } }),
      { step: 0.01 },
    ),
    createTransformDescriptor(
      'rotation.x',
      msg('Rotation X'),
      0,
      (clip) => clip.transform.rotation.x,
      (clip, value) => updateTransform(clip, { rotation: { x: value } }),
      { unit: 'deg', step: 0.1 },
    ),
    createTransformDescriptor(
      'rotation.y',
      msg('Rotation Y'),
      0,
      (clip) => clip.transform.rotation.y,
      (clip, value) => updateTransform(clip, { rotation: { y: value } }),
      { unit: 'deg', step: 0.1 },
    ),
    createTransformDescriptor(
      'rotation.z',
      msg('Rotation'),
      0,
      (clip) => clip.transform.rotation.z,
      (clip, value) => updateTransform(clip, { rotation: { z: value } }),
      { unit: 'deg', step: 0.1, aliases: ['rotation z'] },
    ),
    {
      path: 'speed',
      label: msg('Speed'),
      group: msg('Transform'),
      valueType: 'number',
      animatable: true,
      defaultValue: 1,
      // Negative speeds play in reverse. The timeline store rejects speeds
      // closer to 0 than CLIP_SPEED_MIN_MULTIPLIER, so authoring says so.
      ui: {
        min: -8,
        max: 8,
        minMagnitude: CLIP_SPEED_MIN_MULTIPLIER,
        step: 0.01,
        aliases: ['time stretch', 'playback speed'],
      },
      read: (clip) => clip.speed ?? 1,
      write: (clip, value) => ({ ...clip, speed: value as number }),
    },
  ]);
}
