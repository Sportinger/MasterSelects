import { sameJson } from '../../collab/operations/aggregate';
import type { JsonValue } from '../project/repository/contracts';
import type { MediaFile } from '../../stores/mediaStore/types';
import type { SerializableClip, TimelineClip } from '../../types/timeline';
import { applyCommonRestoredClipFields } from '../../stores/timeline/serialization/loadStateCommonClipRestore';

/** Saved clip fields the runtime keeps in `clip.source`. */
const SOURCE_FIELDS = [
  'liveInputId',
  'naturalDuration',
  'vectorAnimationSettings',
  'threeDEffectorsEnabled',
  'meshType',
  'text3DProperties',
  'modelPrimitiveIndex',
  'modelMaterialSettings',
  'cameraSettings',
  'lightSettings',
  'splatEffectorSettings',
  'gaussianBlendshapes',
  'gaussianSplatSequence',
  'gaussianSplatSettings',
  'modelSequence',
  'transitionOverlay',
] as const;
/** Saved clip fields that keep their name on the runtime clip and are not part of the common restore. */
const DIRECT_FIELDS = [
  'id',
  'trackId',
  'name',
  'signalAssetId',
  'signalRefId',
  'signalRenderAdapterId',
  'startTime',
  'duration',
  'inPoint',
  'outPoint',
  'midiData',
  'automation',
  'scoreData',
  'thumbnails',
  'linkedClipId',
  'linkedGroupId',
  'isComposition',
  'compositionId',
  'reversed',
  'freeRun',
  'is3D',
  'textProperties',
  'captionProperties',
  'captionLayerBinding',
  'text3DProperties',
  'solidColor',
  'solidSize',
  'storyboardProperties',
  'transitionOverlay',
  'mathScene',
  'flock',
  'motion',
  'meshType',
  'transitionSourceTimeOverride',
  'transitionSourceHold',
] as const;
/** Changing one of these needs a new picture or sound source, not only new values. */
const RUNTIME_FIELDS = new Set([
  'mediaFileId',
  'sourceType',
  'liveInputId',
  'isComposition',
  'compositionId',
  'signalAssetId',
  'signalRefId',
  'signalRenderAdapterId',
  'textProperties',
  'captionProperties',
  'captionLayerBinding',
  'text3DProperties',
  'solidColor',
  'solidSize',
  'mathScene',
  'storyboardProperties',
  'transitionOverlay',
  'flock',
  'motion',
  'meshType',
  'modelSequence',
  'modelPrimitiveIndex',
  'gaussianSplatSequence',
  'vectorAnimationSettings',
]);

type Fields = Record<string, unknown>;
const pick = (value: object, fields: readonly string[]): Fields =>
  Object.fromEntries(
    fields.flatMap(field => ((value as Fields)[field] === undefined ? [] : [[field, (value as Fields)[field]]])),
  );
/** Fields whose saved value differs. */
export function changedFields(before: object, after: object): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(field => {
    const a = (before as Fields)[field],
      b = (after as Fields)[field];
    return a !== b && !sameJson(a as JsonValue | undefined, b as JsonValue | undefined);
  });
}
/** Runtime clip with every saved value and no loaded media yet. Saving it writes back exactly what was read. */
export function createClipShell(saved: SerializableClip, media: MediaFile | undefined): TimelineClip {
  return {
    ...pick(saved, DIRECT_FIELDS),
    ...applyCommonRestoredClipFields(saved),
    ...(saved.mediaFileId ? { mediaFileId: saved.mediaFileId } : {}),
    file: media?.file ?? new File([], saved.name || 'pending'),
    source: {
      type: saved.sourceType,
      ...(saved.mediaFileId ? { mediaFileId: saved.mediaFileId } : {}),
      ...pick(saved, SOURCE_FIELDS),
    },
    isLoading: true,
  } as unknown as TimelineClip;
}
/** Values a person edited, as opposed to loaded media; they win over a clip restored a moment earlier. */
export function authoredClipFields(clip: TimelineClip): Partial<TimelineClip> {
  const {
    file: _file,
    source: _source,
    isLoading: _loading,
    needsReload: _reload,
    mediaFileId: _media,
    ...shell
  } = clip;
  return pick(shell, [
    ...DIRECT_FIELDS,
    ...Object.keys(applyCommonRestoredClipFields({ effects: [] } as unknown as SerializableClip)),
  ]) as Partial<TimelineClip>;
}
/** Puts changed saved values into a live clip and leaves its loaded media alone. */
export function patchLiveClip(
  clip: TimelineClip,
  before: SerializableClip,
  after: SerializableClip,
  media: MediaFile | undefined,
): { clip: TimelineClip; reload: boolean } {
  const changed = changedFields(before, after),
    shell = createClipShell(after, media) as unknown as Fields,
    shellSource = shell.source as Fields;
  if (!changed.length) return { clip, reload: false };
  if (
    changed.some(field =>
      ['mediaFileId', 'sourceType', 'isComposition', 'compositionId', 'liveInputId'].includes(field),
    )
  )
    return { clip: shell as unknown as TimelineClip, reload: true };
  const next = { ...clip } as unknown as Fields;
  for (const field of changed) {
    if (field === 'keyframes') continue;
    if ((SOURCE_FIELDS as readonly string[]).includes(field))
      next.source = { ...(next.source as Fields), [field]: shellSource[field] };
    if (field in next || field in shell) next[field] = shell[field];
  }
  return { clip: next as unknown as TimelineClip, reload: changed.some(field => RUNTIME_FIELDS.has(field)) };
}
