import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import { propertyRegistry } from '../../properties';
import {
  resolveClipPropertyAuthoringContext,
  resolveTransformPositionUnitMode,
  writePropertyAuthoringValue,
} from '../../properties/propertyAuthoring';
import type { ToolResult } from '../types';
import type { TimelineClip } from '../../../types/timeline';
import { parseSourceRect } from '../../../utils/sourceRect';
import {
  captureMutationEntitySnapshot,
  describeMutationEntities,
} from './mutationEntityResults';

type TimelineStore = ReturnType<typeof useTimelineStore.getState>;

export async function handleSetTransform(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const clipId = args.clipId as string;
  let clip = timelineStore.clips.find(c => c.id === clipId);
  if (!clip) {
    return { success: false, error: `Clip not found: ${clipId}` };
  }
  let toggled3D = false;
  if (args.is3D !== undefined) {
    if (typeof args.is3D !== 'boolean') return { success: false, error: 'is3D must be a boolean' };
    const sourceType = clip.source?.type;
    if (args.is3D !== !!clip.is3D) {
      // Composition clips carry a 'video' source; they become planes showing their composition frame.
      if (sourceType !== 'video' && sourceType !== 'image') {
        return { success: false, error: 'is3D can only be switched on video, image and composition clips' };
      }
      // Switching resets 3D-specific transform state; later fields apply in the new space.
      useTimelineStore.getState().toggle3D(clipId);
      clip = useTimelineStore.getState().clips.find(c => c.id === clipId) ?? clip;
      toggled3D = true;
    }
  }

  // Get composition resolution for pixel → normalized conversion
  const updates: Record<string, unknown> = {};
  const hasPosition = args.x !== undefined || args.y !== undefined || args.z !== undefined;
  const hasScale =
    args.scaleAll !== undefined ||
    args.scaleX !== undefined ||
    args.scaleY !== undefined ||
    args.scaleZ !== undefined;
  const hasRotation =
    args.rotation !== undefined ||
    args.rotationX !== undefined ||
    args.rotationY !== undefined ||
    args.rotationZ !== undefined;

  if (!hasPosition && !hasScale && !hasRotation
    && args.opacity === undefined && args.blendMode === undefined) {
    if (args.is3D !== undefined) {
      return { success: true, data: { clipId, is3D: !!clip.is3D, toggled3D, updatedProperties: toggled3D ? ['is3D'] : [] } };
    }
    return { success: false, error: 'No transform properties provided' };
  }

  const media = useMediaStore.getState();
  const contextResolution = hasPosition
    ? resolveClipPropertyAuthoringContext({
        clipId,
        compositions: media.compositions,
        activeCompositionId: media.activeCompositionId,
        liveClipIds: timelineStore.clips.map((candidate) => candidate.id),
        positionUnitMode: resolveTransformPositionUnitMode(clip),
      })
    : null;
  if (contextResolution && !contextResolution.ok) {
    const ownerDetails = contextResolution.compositionIds.length > 0
      ? ` (${contextResolution.compositionIds.join(', ')})`
      : '';
    return {
      success: false,
      error: `Cannot resolve property authoring context: ${contextResolution.reason}${ownerDetails}`,
    };
  }
  const authoringContext = contextResolution?.ok
    ? contextResolution.context
    : undefined;
  const propertyInputs: Array<[string, unknown]> = [
    ['position.x', args.x],
    ['position.y', args.y],
    ['position.z', args.z],
    ['scale.all', args.scaleAll],
    ['scale.x', args.scaleX],
    ['scale.y', args.scaleY],
    ['scale.z', args.scaleZ],
    ['rotation.x', args.rotationX],
    ['rotation.y', args.rotationY],
    ['rotation.z', args.rotationZ ?? args.rotation],
    ['opacity', args.opacity],
    ['blendMode', args.blendMode],
  ];

  let workingClip = clip;
  try {
    for (const [path, value] of propertyInputs) {
      if (value === undefined) continue;
      workingClip = writePropertyAuthoringValue(
        propertyRegistry,
        workingClip,
        path,
        value,
        authoringContext,
      );
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (hasPosition) updates.position = workingClip.transform.position;
  if (hasScale) updates.scale = workingClip.transform.scale;
  if (hasRotation) updates.rotation = workingClip.transform.rotation;
  if (args.opacity !== undefined) updates.opacity = workingClip.transform.opacity;
  if (args.blendMode !== undefined) updates.blendMode = workingClip.transform.blendMode;

  const mutationSnapshot = captureMutationEntitySnapshot('transform', [clip]);
  const currentClip = clip;
  const { updateClipTransform, invalidateCache } = useTimelineStore.getState();
  updateClipTransform(clipId, updates);
  invalidateCache();

  return {
    success: true,
    data: {
      clipId,
      ...(args.is3D !== undefined ? { is3D: !!currentClip.is3D, toggled3D } : {}),
      updatedProperties: toggled3D ? ['is3D', ...Object.keys(updates)] : Object.keys(updates),
      ...describeMutationEntities(
        mutationSnapshot,
        useTimelineStore.getState().clips.filter((candidate) => candidate.id === clipId),
      ),
    },
  };
}

/** Visual sources whose pixels a source region can select. */
const SOURCE_RECT_SOURCE_TYPES = new Set(['video', 'image', 'text', 'solid']);

function supportsSourceRect(clip: TimelineClip): boolean {
  return clip.isComposition === true || SOURCE_RECT_SOURCE_TYPES.has(clip.source?.type ?? '');
}

export async function handleSetClipSourceRect(
  args: Record<string, unknown>,
  timelineStore: TimelineStore,
): Promise<ToolResult> {
  const clipId = args.clipId as string;
  const clip = timelineStore.clips.find(c => c.id === clipId);
  if (!clip) {
    return { success: false, error: `Clip not found: ${clipId}` };
  }
  if (args.sourceRect === undefined) {
    return { success: false, error: 'sourceRect is required: { x, y, width, height } normalized 0-1, or null to clear it' };
  }
  if (!supportsSourceRect(clip)) {
    return {
      success: false,
      error: `sourceRect applies to video, image, text, solid and composition clips, not ${clip.source?.type ?? 'this clip'}`,
    };
  }
  const parsed = parseSourceRect(args.sourceRect);
  if (!parsed.ok) return { success: false, error: parsed.error };

  const previous = clip.sourceRect ? { ...clip.sourceRect } : null;
  const { updateClip, invalidateCache } = useTimelineStore.getState();
  updateClip(clipId, { sourceRect: parsed.rect ? { ...parsed.rect } : undefined });
  invalidateCache();
  const applied = useTimelineStore.getState().clips.find(c => c.id === clipId)?.sourceRect;
  if (JSON.stringify(applied ?? null) !== JSON.stringify(parsed.rect ?? null)) {
    return { success: false, error: 'The source region was not applied (is the clip on a locked track?)' };
  }

  return {
    success: true,
    data: {
      clipId,
      sourceRect: parsed.rect ?? null,
      previousSourceRect: previous,
      is3D: clip.is3D === true,
    },
  };
}
