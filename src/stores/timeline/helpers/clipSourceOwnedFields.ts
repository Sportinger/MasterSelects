// Clip data the saved project lists beside the clip's other fields (`clip.modelMaterialSettings`),
// while the running clip keeps it in `clip.source`, where the renderer reads it. A clip update that
// names such a field at the top would land beside the source and change nothing, so it is moved
// into the source: both spellings then do what the caller meant.
import { Logger } from '../../../services/logger';
import type { TimelineClip, TimelineClipDataSource } from '../../../types/timeline';

const log = Logger.create('ClipUpdate');

const SOURCE_OWNED_FIELDS = [
  'modelMaterialSettings', 'modelPrimitiveIndex', 'modelSequence',
  'cameraSettings', 'lightSettings', 'splatEffectorSettings', 'threeDEffectorsEnabled',
  'gaussianBlendshapes', 'gaussianSplatSequence', 'gaussianSplatSettings',
  'vectorAnimationSettings', 'liveInputId', 'naturalDuration',
] as const satisfies readonly Exclude<keyof TimelineClipDataSource, keyof TimelineClip>[];

const reported = new Set<string>();

function reportOnce(key: string, report: () => void): void {
  if (reported.has(key)) return;
  reported.add(key);
  report();
}

/** The same updates with source-owned fields moved into `source`. Returns `updates` itself when there are none. */
export function moveSourceOwnedClipUpdates(clip: TimelineClip, updates: Partial<TimelineClip>): Partial<TimelineClip> {
  const given = updates as Record<string, unknown>;
  const moved = SOURCE_OWNED_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(given, field));
  if (moved.length === 0) return updates;

  const rest: Record<string, unknown> = { ...given };
  const sourcePatch: Record<string, unknown> = {};
  for (const field of moved) {
    sourcePatch[field] = rest[field];
    delete rest[field];
  }

  const source = updates.source ?? clip.source;
  if (!source) {
    reportOnce(`no-source:${moved.join(',')}`, () => log.warn('Clip update left out: the clip has no source to hold these fields', {
      clipId: clip.id, fields: moved,
    }));
    return rest as Partial<TimelineClip>;
  }
  reportOnce(`moved:${moved.join(',')}`, () => log.info('Clip update applied to clip.source, where these fields live', { fields: moved }));
  return { ...rest, source: { ...source, ...sourcePatch } } as Partial<TimelineClip>;
}
