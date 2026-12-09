import { clonePlanarTracks } from '../../../services/planarTracking/clonePlanarTracks';
import { cloneTerrainAnchorConnector, cloneTerrainAttachment, cloneTerrainScreenAnchor } from '../../../types/terrainAttachment';
import { cloneTrackingBinding } from '../../../types/trackingBinding';
import { clonePersistedClipAudioState } from '../../../services/audio/clipAudioStatePersistence';
import { cloneClipNodeGraph } from '../../../services/nodeGraph';
import { normalizeTransitionInstanceParams } from '../../../transitions';
import type { SerializableClip, TimelineClip } from '../types';
import { restorePersistedClipVideoState } from '../nestedRestore';

export function applyCommonRestoredClipFields(serializedClip: SerializableClip): Pick<
  TimelineClip,
  | 'videoState'
  | 'audioState'
  | 'transform'
  | 'videoInspectorSections'
  | 'effects'
  | 'planarTracks'
  | 'trackingBinding'
  | 'terrainAttachment'
  | 'terrainScreenAnchor'
  | 'terrainAnchorConnector'
  | 'transitionIn'
  | 'transitionOut'
  | 'transitionSourceMap'
  | 'transitionRecipeBlendWindows'
  | 'colorCorrection'
  | 'colorGradeMode'
  | 'labelColor'
  | 'localColorCorrection'
  | 'nodeGraph'
  | 'sceneGraphOutput'
  | 'masks'
  | 'timeRemap'
  | 'speed'
  | 'preservesPitch'
  | 'followsLinkedVideoSpeed'
  | 'sourceRect'
  | 'transitionRender'
  | 'parentClipId'
  | 'linkedClipId'
  | 'linkedGroupId'
  | 'editableHook'
> {
  return {
    videoState: restorePersistedClipVideoState(serializedClip),
    audioState: clonePersistedClipAudioState(serializedClip.audioState),
    transform: serializedClip.transform,
    videoInspectorSections: serializedClip.videoInspectorSections
      ? { ...serializedClip.videoInspectorSections }
      : undefined,
    effects: serializedClip.effects || [],
    planarTracks: clonePlanarTracks(serializedClip.planarTracks),
    trackingBinding: cloneTrackingBinding(serializedClip.trackingBinding),
    terrainAttachment: cloneTerrainAttachment(serializedClip.terrainAttachment),
    terrainScreenAnchor: cloneTerrainScreenAnchor(serializedClip.terrainScreenAnchor),
    terrainAnchorConnector: cloneTerrainAnchorConnector(serializedClip.terrainAnchorConnector),
    transitionIn: serializedClip.transitionIn ? normalizeTransitionInstanceParams(structuredClone(serializedClip.transitionIn)) : undefined,
    transitionOut: serializedClip.transitionOut ? normalizeTransitionInstanceParams(structuredClone(serializedClip.transitionOut)) : undefined,
    transitionSourceMap: serializedClip.transitionSourceMap ? structuredClone(serializedClip.transitionSourceMap) : undefined,
    transitionRecipeBlendWindows: serializedClip.transitionRecipeBlendWindows ? structuredClone(serializedClip.transitionRecipeBlendWindows) : undefined,
    colorCorrection: serializedClip.colorCorrection ? structuredClone(serializedClip.colorCorrection) : undefined,
    colorGradeMode: serializedClip.colorGradeMode,
    labelColor: serializedClip.labelColor,
    localColorCorrection: serializedClip.localColorCorrection
      ? structuredClone(serializedClip.localColorCorrection)
      : undefined,
    sceneGraphOutput: serializedClip.sceneGraphOutput,
    nodeGraph: cloneClipNodeGraph(serializedClip.nodeGraph),
    masks: serializedClip.masks,
    timeRemap: serializedClip.timeRemap ? structuredClone(serializedClip.timeRemap) : undefined,
    speed: serializedClip.speed,
    preservesPitch: serializedClip.preservesPitch,
    followsLinkedVideoSpeed: serializedClip.followsLinkedVideoSpeed,
    sourceRect: serializedClip.sourceRect ? { ...serializedClip.sourceRect } : undefined,
    transitionRender: serializedClip.transitionRender ? structuredClone(serializedClip.transitionRender) : undefined,
    parentClipId: serializedClip.parentClipId,
    // Links belong to every clip kind: a solid or text clip linked to audio kept its link only until the next undo or reload.
    linkedClipId: serializedClip.linkedClipId,
    linkedGroupId: serializedClip.linkedGroupId,
    editableHook: serializedClip.editableHook ? { ...serializedClip.editableHook } : undefined,
  };
}

export function createLoadStateLiveInputClip(serializedClip: SerializableClip): TimelineClip | undefined {
  if (!serializedClip.liveInputId) return undefined;
  return {
    id: serializedClip.id,
    trackId: serializedClip.trackId,
    name: serializedClip.name || 'Live Input',
    file: new File([], 'live-input.dat', { type: 'application/octet-stream' }),
    mediaFileId: serializedClip.mediaFileId || serializedClip.liveInputId,
    startTime: serializedClip.startTime,
    duration: serializedClip.duration,
    inPoint: serializedClip.inPoint,
    outPoint: serializedClip.outPoint,
    source: {
      type: 'video',
      liveInputId: serializedClip.liveInputId,
      mediaFileId: serializedClip.mediaFileId || serializedClip.liveInputId,
      naturalDuration: Number.MAX_SAFE_INTEGER,
    },
    is3D: serializedClip.is3D,
    ...applyCommonRestoredClipFields(serializedClip),
    isLoading: false,
  };
}
