// Settings of lights, model materials and solids as registry properties, so describeClip lists
// them and setClipProperties validates them like every other property. They live in the clip
// source (light, material) or on the clip (solid colour). Light intensity, diameter, shadow
// strength and colour channels are keyframeable (getInterpolatedClipLightSettings); material and
// solid values are plain values the renderer reads as they are, so they say animatable: false.
import { msg, msgx } from '../../i18n';
import type { TimelineClip } from '../../types/timeline';
import type { PropertyDescriptor, PropertyValue } from '../../types/propertyRegistry';
import {
  DEFAULT_LIGHT_CLIP_SETTINGS,
  hexToRgb01,
  mergeLightClipSettings,
  rgb01ToHex,
  type LightClipSettings,
} from '../../types/light';
import {
  DEFAULT_MODEL_MATERIAL_SETTINGS,
  mergeModelMaterialSettings,
  type ModelMaterialSettings,
} from '../../types/modelMaterial';

type Range = { min?: number; max?: number; step?: number };
type FieldSpec<K extends string> =
  | { key: K; label: string; valueType: 'number'; range: Range; unit?: string }
  | { key: K; label: string; valueType: 'boolean' }
  | { key: K; label: string; valueType: 'color' }
  | { key: K; label: string; valueType: 'enum'; options: readonly string[] };

const LIGHT_FIELDS: readonly FieldSpec<keyof LightClipSettings>[] = [
  { key: 'kind', label: msg('Light Type'), valueType: 'enum', options: ['point', 'panel', 'environment'] },
  { key: 'color', label: msg('Light Color'), valueType: 'color' },
  { key: 'intensity', label: msg('Intensity'), valueType: 'number', range: { min: 0, max: 100, step: 0.01 } },
  { key: 'diameter', label: msg('Diameter'), valueType: 'number', range: { min: 0.01, max: 1000, step: 0.01 }, unit: 'scene-unit' },
  { key: 'castsShadows', label: msg('Casts Shadows'), valueType: 'boolean' },
  { key: 'shadowStrength', label: msg('Shadow Strength'), valueType: 'number', range: { min: 0, max: 1, step: 0.01 } },
];

const MATERIAL_FIELDS: readonly FieldSpec<keyof ModelMaterialSettings>[] = [
  { key: 'overrideBaseColor', label: msg('Override Base Color'), valueType: 'boolean' },
  { key: 'baseColor', label: msg('Base Color'), valueType: 'color' },
  { key: 'useEmbeddedTexture', label: msg('Use Embedded Texture'), valueType: 'boolean' },
  { key: 'shading', label: msg('Shading'), valueType: 'enum', options: ['asset', 'lit', 'unlit'] },
  { key: 'uvScaleX', label: msg('UV Scale X'), valueType: 'number', range: { min: -100, max: 100, step: 0.01 } },
  { key: 'uvScaleY', label: msg('UV Scale Y'), valueType: 'number', range: { min: -100, max: 100, step: 0.01 } },
  { key: 'uvOffsetX', label: msg('UV Offset X'), valueType: 'number', range: { min: -100, max: 100, step: 0.01 } },
  { key: 'uvOffsetY', label: msg('UV Offset Y'), valueType: 'number', range: { min: -100, max: 100, step: 0.01 } },
  { key: 'roughness', label: msg('Roughness'), valueType: 'number', range: { min: 0, max: 1, step: 0.01 } },
  { key: 'metallic', label: msg('Metallic'), valueType: 'number', range: { min: 0, max: 1, step: 0.01 } },
  { key: 'emissionColor', label: msg('Emission Color'), valueType: 'color' },
  { key: 'emissionStrength', label: msg('Emission Strength'), valueType: 'number', range: { min: 0, max: 100, step: 0.01 } },
];

const MATERIAL_DEFAULTS: Required<ModelMaterialSettings> = {
  ...DEFAULT_MODEL_MATERIAL_SETTINGS, roughness: 1, metallic: 0, emissionColor: '#000000', emissionStrength: 0,
};

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const HEX_COLOR_WITH_ALPHA = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * A colour as #rgb or #rrggbb (#rrggbbaa only where alpha is allowed, as on solids); callers refuse anything
 * else instead of falling back to a default.
 */
export function isHexColor(value: unknown, options: { alpha?: boolean } = {}): value is string {
  return typeof value === 'string' && (options.alpha ? HEX_COLOR_WITH_ALPHA : HEX_COLOR).test(value.trim());
}

const ANIMATABLE_LIGHT_FIELDS = new Set(['intensity', 'diameter', 'shadowStrength']);

function descriptorFor<K extends string>(
  path: string,
  group: string,
  spec: FieldSpec<K>,
  defaultValue: PropertyValue,
  read: (clip: TimelineClip) => PropertyValue | undefined,
  write: (clip: TimelineClip, value: PropertyValue) => TimelineClip,
  animatable = false,
): PropertyDescriptor {
  const ui = spec.valueType === 'number'
    ? { ...spec.range, ...(spec.unit ? { unit: spec.unit } : {}) }
    : spec.valueType === 'enum'
      ? { options: spec.options.map((value) => ({ value, label: value })) }
      : undefined;
  return {
    path,
    label: spec.label,
    group,
    valueType: spec.valueType,
    animatable,
    defaultValue,
    ...(ui ? { ui } : {}),
    read,
    write,
  };
}

function lightDescriptor(spec: FieldSpec<keyof LightClipSettings>): PropertyDescriptor {
  return descriptorFor(`light.${spec.key}`, 'Light', spec, DEFAULT_LIGHT_CLIP_SETTINGS[spec.key],
    (clip) => mergeLightClipSettings(clip.source?.lightSettings)[spec.key],
    (clip, value) => clip.source?.type !== 'light' ? clip : {
      ...clip,
      source: { ...clip.source, lightSettings: mergeLightClipSettings({ ...clip.source.lightSettings, [spec.key]: value }) },
    }, ANIMATABLE_LIGHT_FIELDS.has(spec.key));
}

const LIGHT_CHANNELS = ['r', 'g', 'b'] as const;

/** One colour channel 0..1 (light.color.r/g/b), the keyframeable form of the light colour. */
function lightChannelDescriptor(channel: typeof LIGHT_CHANNELS[number]): PropertyDescriptor {
  const index = LIGHT_CHANNELS.indexOf(channel);
  return {
    path: `light.color.${channel}`,
    label: `Light Color ${channel.toUpperCase()}`,
    group: msgx('lamp', 'Light'),
    valueType: 'number',
    animatable: true,
    defaultValue: 1,
    ui: { min: 0, max: 1, step: 0.001 },
    read: (clip) => hexToRgb01(mergeLightClipSettings(clip.source?.lightSettings).color)[index],
    write: (clip, value) => {
      if (clip.source?.type !== 'light') return clip;
      const settings = mergeLightClipSettings(clip.source.lightSettings);
      const rgb = hexToRgb01(settings.color);
      rgb[index] = Number(value);
      return { ...clip, source: { ...clip.source, lightSettings: { ...settings, color: rgb01ToHex(rgb[0], rgb[1], rgb[2]) } } };
    },
  };
}

function materialDescriptor(spec: FieldSpec<keyof ModelMaterialSettings>): PropertyDescriptor {
  return descriptorFor(`material.${spec.key}`, 'Material', spec, MATERIAL_DEFAULTS[spec.key],
    (clip) => ({ ...MATERIAL_DEFAULTS, ...mergeModelMaterialSettings(clip.source?.modelMaterialSettings) })[spec.key],
    (clip, value) => clip.source?.type !== 'model' ? clip : {
      ...clip,
      source: {
        ...clip.source,
        modelMaterialSettings: mergeModelMaterialSettings({ ...clip.source.modelMaterialSettings, [spec.key]: value }),
      },
    });
}

const SOLID_COLOR: PropertyDescriptor = {
  path: 'solid.color',
  label: msg('Solid Color'),
  group: msg('Solid'),
  valueType: 'color',
  animatable: false,
  defaultValue: '#ffffff',
  read: (clip) => clip.solidColor ?? '#ffffff',
  // The solid's canvas is redrawn by the store (updateSolidColor); this only states the value.
  write: (clip, value) => clip.source?.type !== 'solid' ? clip : { ...clip, solidColor: String(value) },
};

/**
 * Material settings reach the renderer only for imported models: primitive meshes and 3D text render as
 * their own scene layer kinds, which ignore modelMaterialSettings. Listing them there would be a silent no-op.
 */
function isImportedModel(clip: TimelineClip): boolean {
  return clip.source?.type === 'model' && !clip.source.meshType;
}

export function getSceneObjectDescriptorForPath(path: string, clip?: TimelineClip): PropertyDescriptor | undefined {
  const type = clip?.source?.type;
  if (path.startsWith('light.') && (!clip || type === 'light')) {
    const channel = LIGHT_CHANNELS.find((candidate) => path === `light.color.${candidate}`);
    if (channel) return lightChannelDescriptor(channel);
    const spec = LIGHT_FIELDS.find((field) => `light.${field.key}` === path);
    return spec ? lightDescriptor(spec) : undefined;
  }
  if (path.startsWith('material.') && (!clip || isImportedModel(clip))) {
    const spec = MATERIAL_FIELDS.find((field) => `material.${field.key}` === path);
    return spec ? materialDescriptor(spec) : undefined;
  }
  if (path === 'solid.color' && (!clip || type === 'solid')) return SOLID_COLOR;
  return undefined;
}

export function getSceneObjectDescriptorsForClip(clip: TimelineClip): PropertyDescriptor[] {
  switch (clip.source?.type) {
    case 'light': return [...LIGHT_FIELDS.map(lightDescriptor), ...LIGHT_CHANNELS.map(lightChannelDescriptor)];
    case 'model': return isImportedModel(clip) ? MATERIAL_FIELDS.map(materialDescriptor) : [];
    case 'solid': return [SOLID_COLOR];
    default: return [];
  }
}
