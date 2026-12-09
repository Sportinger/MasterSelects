// describeClip and setClipProperties: one surface over the property registry for every clip type.
// describeClip lists each property a clip has, with type, unit, range and current value;
// setClipProperties checks every path and value against that list before it changes anything,
// so an unknown path or a wrong value is an error instead of a silent no-op.
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import { propertyRegistry } from '../../properties';
import {
  describePropertyAuthoringDescriptor,
  propertyValueFromStorage,
  propertyValueToStorage,
  resolveClipPropertyAuthoringContext,
  resolveTransformPositionUnitMode,
  validatePropertyAuthoringValue,
} from '../../properties/propertyAuthoring';
import { handleAddKeyframe } from './keyframes';
import { isHexColor } from '../../properties/sceneObjectProperties';
import type { PropertyAuthoringContext, PropertyDescriptor, PropertyValue } from '../../../types/propertyRegistry';
import type { TimelineClip } from '../../../types/timeline';
import type { ToolResult } from '../types';

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

/** How a property reaches the store; the registry write alone only describes the new clip. */
type CommitDomain = 'transform' | 'source' | 'solid' | 'text' | 'effect';

const TRANSFORM_PATH = /^(opacity|blendMode|(position|scale|rotation)\.(x|y|z|all))$/;

/** Tools for properties setClipProperties does not write itself, by path prefix. */
const OTHER_WRITERS: ReadonlyArray<[string, string]> = [
  ['speed', 'setClipSpeed'],
  ['color.', 'the color correction tools'],
  ['mask.', 'the mask tools (addMaskPathKeyframe and friends)'],
  ['flock.', 'updateFlockClip'],
  ['vector.', 'the vector animation tools'],
  ['audioEffect.', 'the audio effect tools'],
];

export function describeClipKind(clip: TimelineClip): string {
  if (clip.isComposition) return 'composition';
  if (clip.motion) return 'motion';
  const type = clip.source?.type ?? 'unknown';
  if (type === 'model' && clip.source?.meshType) return `mesh:${clip.source.meshType}`;
  return type;
}

function commitDomain(path: string, clip: TimelineClip): CommitDomain | null {
  if (TRANSFORM_PATH.test(path)) return 'transform';
  if (path.startsWith('camera.') || path.startsWith('light.') || path.startsWith('material.')) return 'source';
  if (path === 'solid.color') return 'solid';
  if (path.startsWith('text.') && clip.textProperties) return 'text';
  if (path.startsWith('effect.') && clip.effects?.some((effect) => path.startsWith(`effect.${effect.id}.`))) return 'effect';
  return null;
}

function otherWriter(path: string): string {
  return OTHER_WRITERS.find(([prefix]) => path === prefix || path.startsWith(prefix))?.[1]
    ?? 'the matching tool from list()';
}

/**
 * The composition context converts 2D positions between pixels and storage units. Only position paths need
 * it; without it they are refused with the reason, everything else still works.
 */
interface ResolvedContext { context?: PropertyAuthoringContext; missingReason?: string }

function needsContext(descriptor: PropertyDescriptor): boolean {
  return descriptor.authoring?.codec === 'transform-position';
}

function resolveContext(clip: TimelineClip, timeline: TimelineState): ResolvedContext {
  const media = useMediaStore.getState();
  const resolution = resolveClipPropertyAuthoringContext({
    clipId: clip.id,
    compositions: media.compositions,
    activeCompositionId: media.activeCompositionId,
    liveClipIds: timeline.clips.map((candidate) => candidate.id),
    positionUnitMode: resolveTransformPositionUnitMode(clip),
  });
  return resolution.ok
    ? { context: resolution.context }
    : { missingReason: `the clip's composition cannot be resolved (${resolution.reason}), so 2D position units are unknown` };
}

function descriptorsOf(clip: TimelineClip): PropertyDescriptor[] {
  return propertyRegistry.getAllDescriptors(clip.effects ? clip : { ...clip, effects: [] });
}

function keyframeCount(timeline: TimelineState, clipId: string, path: string): number {
  return (timeline.clipKeyframes.get(clipId) ?? []).filter((keyframe) => keyframe.property === path).length;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** Paths that contain the wanted one, share its last segment, or differ from it by a typo or two. */
function similarPaths(path: string, descriptors: PropertyDescriptor[]): string[] {
  const wanted = path.toLowerCase();
  const tail = wanted.split('.').at(-1) ?? wanted;
  return descriptors
    .map((descriptor) => descriptor.path)
    .filter((candidate) => {
      const lower = candidate.toLowerCase();
      return lower.includes(wanted) || wanted.includes(lower) || lower.endsWith(`.${tail}`)
        || editDistance(lower, wanted) <= 2;
    })
    .slice(0, 6);
}

export async function handleDescribeClip(args: Record<string, unknown>): Promise<ToolResult> {
  const timeline = useTimelineStore.getState();
  const clip = timeline.clips.find((candidate) => candidate.id === args.clipId);
  if (!clip) return { success: false, error: `Clip not found: ${String(args.clipId)}` };
  const { context, missingReason } = resolveContext(clip, timeline);
  const query = typeof args.query === 'string' ? args.query : undefined;
  const group = typeof args.group === 'string' ? args.group : undefined;
  const descriptors = propertyRegistry.search({ clip: clip.effects ? clip : { ...clip, effects: [] }, query, group });
  const properties = descriptors.map((descriptor) => {
    let view: Record<string, unknown>;
    try {
      if (!context && needsContext(descriptor)) throw new Error(`Value unavailable: ${missingReason}.`);
      const { ui: _ui, aliases, ...rest } = describePropertyAuthoringDescriptor(descriptor, { context, clip });
      view = { ...rest, ...(aliases.length > 0 ? { aliases } : {}) };
    } catch (error) {
      view = { path: descriptor.path, label: descriptor.label, group: descriptor.group, valueType: descriptor.valueType,
        animatable: descriptor.animatable, valueError: error instanceof Error ? error.message : String(error) };
    }
    const domain = commitDomain(descriptor.path, clip);
    const blocked = !context && needsContext(descriptor);
    const keyframes = keyframeCount(timeline, clip.id, descriptor.path);
    return {
      ...view,
      writable: descriptor.write !== undefined && domain !== null && !blocked,
      ...(descriptor.write && !domain ? { writeWith: otherWriter(descriptor.path) } : {}),
      ...(keyframes > 0 ? { keyframes } : {}),
    };
  });
  return {
    success: true,
    data: {
      clipId: clip.id,
      name: clip.name,
      kind: describeClipKind(clip),
      trackId: clip.trackId,
      startTime: clip.startTime,
      duration: clip.duration,
      groups: [...new Set(descriptors.map((descriptor) => descriptor.group))],
      properties,
      note: 'Values are in the listed units. setClipProperties sets writable values; setKeyframes animates the animatable ones.',
    },
  };
}

interface PlannedWrite {
  path: string;
  descriptor: PropertyDescriptor;
  domain: CommitDomain;
  requested: PropertyValue;
  stored: PropertyValue;
  before: PropertyValue | undefined;
}

function planWrites(clip: TimelineClip, values: Record<string, unknown>, { context, missingReason }: ResolvedContext) {
  const descriptors = descriptorsOf(clip);
  const errors: string[] = [];
  const planned: PlannedWrite[] = [];
  let working = clip;
  for (const [path, requested] of Object.entries(values)) {
    const descriptor = descriptors.find((candidate) => candidate.path === path);
    if (!descriptor) {
      const similar = similarPaths(path, descriptors);
      errors.push(`${path}: unknown property for this ${describeClipKind(clip)} clip.${similar.length ? ` Similar: ${similar.join(', ')}.` : ''}`);
      continue;
    }
    const domain = commitDomain(path, clip);
    if (!descriptor.write || !domain) {
      errors.push(`${path}: setClipProperties does not write it; use ${otherWriter(path)}.`);
      continue;
    }
    if (!context && needsContext(descriptor)) {
      errors.push(`${path}: ${missingReason}.`);
      continue;
    }
    if (descriptor.valueType === 'color' && !isHexColor(requested, { alpha: domain === 'solid' })) {
      errors.push(`${path}: must be a colour like "#ff8800"${domain === 'solid' ? ' (or "#ff880080" with alpha)' : ''}.`);
      continue;
    }
    try {
      const stored = propertyValueToStorage(descriptor, requested as PropertyValue, context);
      const before = descriptor.read?.(working, path);
      working = descriptor.write(working, stored, path);
      planned.push({ path, descriptor, domain, requested: requested as PropertyValue, stored, before });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { errors, planned, working };
}

function commit(clip: TimelineClip, working: TimelineClip, planned: PlannedWrite[]): void {
  const store = useTimelineStore.getState();
  const domains = new Set(planned.map((write) => write.domain));
  if (domains.has('transform')) {
    const touched = planned.filter((write) => write.domain === 'transform').map((write) => write.path.split('.')[0]);
    const { position, scale, rotation, opacity, blendMode } = working.transform;
    const all = { position, scale, rotation, opacity, blendMode } as Record<string, unknown>;
    store.updateClipTransform(clip.id, Object.fromEntries([...new Set(touched)].map((key) => [key, all[key]])));
  }
  if (domains.has('source')) store.updateClip(clip.id, { source: working.source });
  for (const write of planned) {
    if (write.domain === 'solid') store.updateSolidColor(clip.id, String(write.stored));
  }
  const textKeys = planned.filter((write) => write.domain === 'text').map((write) => write.path.slice('text.'.length));
  if (textKeys.length > 0 && working.textProperties) {
    const source = working.textProperties as unknown as Record<string, unknown>;
    store.updateTextProperties(clip.id, Object.fromEntries(textKeys.map((key) => [key, source[key]])));
  }
  for (const write of planned.filter((entry) => entry.domain === 'effect')) {
    const effect = clip.effects.find((candidate) => write.path.startsWith(`effect.${candidate.id}.`));
    if (effect) store.updateClipEffect(clip.id, effect.id, { [write.path.slice(`effect.${effect.id}.`.length)]: write.stored as never });
  }
  store.invalidateCache();
}

export async function handleSetClipProperties(args: Record<string, unknown>): Promise<ToolResult> {
  return setClipPropertiesNow(args);
}

/**
 * The synchronous core of setClipProperties, for callers that write after an await and must run it inside
 * their tool transaction (createClip).
 */
export function setClipPropertiesNow(args: Record<string, unknown>): ToolResult {
  const timeline = useTimelineStore.getState();
  const clip = timeline.clips.find((candidate) => candidate.id === args.clipId);
  if (!clip) return { success: false, error: `Clip not found: ${String(args.clipId)}` };
  if (timeline.tracks.find((track) => track.id === clip.trackId)?.locked) {
    return { success: false, error: `Clip is on a locked track: ${clip.id}` };
  }
  const values = args.values;
  if (!values || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length === 0) {
    return { success: false, error: 'values must map property paths to values, e.g. { "opacity": 0.5, "light.intensity": 2 }. describeClip lists the paths.' };
  }
  const resolved = resolveContext(clip, timeline);
  const { context } = resolved;
  const { errors, planned, working } = planWrites(clip, values as Record<string, unknown>, resolved);
  if (errors.length > 0) {
    return { success: false, error: `Nothing was changed. ${errors.join(' ')}`, data: { errors } };
  }
  commit(clip, working, planned);

  const after = useTimelineStore.getState();
  const updated = after.clips.find((candidate) => candidate.id === clip.id) ?? clip;
  const warnings: string[] = [];
  const changed = planned.map((write) => {
    const storedAfter = write.descriptor.read?.(updated, write.path);
    let value: PropertyValue | undefined;
    try {
      value = storedAfter === undefined ? undefined : propertyValueFromStorage(write.descriptor, storedAfter, context);
    } catch {
      value = storedAfter;
    }
    if (JSON.stringify(value) !== JSON.stringify(write.requested)) {
      warnings.push(`${write.path} became ${JSON.stringify(value)} instead of ${JSON.stringify(write.requested)}.`);
    }
    const keyframes = keyframeCount(after, clip.id, write.path);
    if (keyframes > 0) {
      warnings.push(`${write.path} has ${keyframes} keyframes; they decide the value while the clip plays. setKeyframes changes them.`);
    }
    let before = write.before;
    try {
      before = before === undefined ? undefined : propertyValueFromStorage(write.descriptor, before, context);
    } catch { /* keep the stored form */ }
    return { path: write.path, before, value };
  });
  return {
    success: true,
    data: { clipId: clip.id, changed, ...(warnings.length > 0 ? { warnings } : {}) },
  };
}

interface KeyframeInput { time: number; value: number; easing?: string }

function parseKeyframeList(raw: unknown): KeyframeInput[] | string {
  if (!Array.isArray(raw)) return 'keyframes must be an array of { time, value, easing? }; [] removes all keyframes of the property.';
  const parsed: KeyframeInput[] = [];
  for (const [index, entry] of raw.entries()) {
    const item = Array.isArray(entry) ? { time: entry[0], value: entry[1], easing: entry[2] } : entry as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') return `keyframes[${index}] must be { time, value, easing? } or [time, value, easing?].`;
    if (typeof item.time !== 'number' || !Number.isFinite(item.time)) return `keyframes[${index}].time must be a finite number of seconds from the clip start.`;
    if (typeof item.value !== 'number' || !Number.isFinite(item.value)) return `keyframes[${index}].value must be a finite number.`;
    if (item.easing !== undefined && typeof item.easing !== 'string') return `keyframes[${index}].easing must be a string.`;
    parsed.push({ time: item.time, value: item.value, ...(item.easing ? { easing: item.easing as string } : {}) });
  }
  const times = parsed.map((key) => key.time).toSorted((a, b) => a - b);
  const clash = times.find((time, index) => index > 0 && time - times[index - 1] < 0.01);
  if (clash !== undefined) return `Two keyframes at ${clash}s: keep keyframe times at least 0.01 s apart.`;
  return parsed;
}

/**
 * setKeyframes: the property's whole animation in one call. Old keyframes of the property go, the given ones
 * come, all as one undo step; everything is checked before anything changes.
 */
export async function handleSetKeyframes(args: Record<string, unknown>): Promise<ToolResult> {
  const timeline = useTimelineStore.getState();
  const clip = timeline.clips.find((candidate) => candidate.id === args.clipId);
  if (!clip) return { success: false, error: `Clip not found: ${String(args.clipId)}` };
  if (timeline.tracks.find((track) => track.id === clip.trackId)?.locked) {
    return { success: false, error: `Clip is on a locked track: ${clip.id}` };
  }
  const property = typeof args.property === 'string' ? args.property : '';
  const descriptors = descriptorsOf(clip);
  const descriptor = descriptors.find((candidate) => candidate.path === property);
  if (!descriptor) {
    const similar = similarPaths(property, descriptors.filter((candidate) => candidate.animatable));
    const hint = similar.length ? ` Similar: ${similar.join(', ')}.` : '';
    return {
      success: false,
      error: `${property || '(no property)'}: unknown property for this ${describeClipKind(clip)} clip.${hint} describeClip lists the animatable paths.`,
    };
  }
  if (!descriptor.animatable || descriptor.valueType !== 'number') {
    return { success: false, error: `${property} cannot be keyframed${descriptor.animatable ? ' (only numeric values animate)' : ''}; set it with setClipProperties.` };
  }
  const keyframes = parseKeyframeList(args.keyframes);
  if (typeof keyframes === 'string') return { success: false, error: keyframes };
  const warnings: string[] = [];
  for (const key of keyframes) {
    try {
      validatePropertyAuthoringValue(descriptor, key.value);
    } catch (error) {
      return { success: false, error: `Nothing was changed. At ${key.time}s: ${error instanceof Error ? error.message : String(error)}` };
    }
    if (key.time < 0 || key.time > clip.duration) {
      warnings.push(`The keyframe at ${key.time}s lies outside the clip (0 to ${clip.duration}s) and was placed at its edge.`);
    }
  }

  const removed = (timeline.clipKeyframes.get(clip.id) ?? []).filter((keyframe) => keyframe.property === property);
  for (const keyframe of removed) useTimelineStore.getState().removeKeyframe(keyframe.id);
  if (keyframes.length === 0) {
    useTimelineStore.getState().invalidateCache();
    return { success: true, data: { clipId: clip.id, property, removed: removed.length, keyframes: [] } };
  }
  const added = await handleAddKeyframe({
    clipId: clip.id,
    keys: { [property]: keyframes.map((key) => key.easing ? [key.time, key.value, key.easing] : [key.time, key.value]) },
  }, useTimelineStore.getState());
  // A failed tool call is rolled back by its agent transaction, so the removed keyframes come back too.
  if (!added.success) return { success: false, error: added.error ?? 'The timeline refused the keyframes.' };
  const written = (added.data as { keyframes?: unknown[] } | undefined)?.keyframes
    ?? [added.data];
  return {
    success: true,
    data: { clipId: clip.id, property, removed: removed.length, keyframes: written, ...(warnings.length ? { warnings } : {}) },
  };
}
