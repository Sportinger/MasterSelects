import type {
  AudioEffectInstance,
  ClipTransform,
  ColorCorrectionState,
  ColorNodeType,
  ColorParamValue,
  ColorViewMode,
  Effect,
  MathObject,
  MathParameter,
  MathSceneDefinition,
  MaskVertex,
  Text3DProperties,
  TextBoundsPath,
  TextClipProperties,
  TimelineClip,
} from '../../../types';
import type {
  AutomationPoint,
  MidiClipAutomation,
  MidiClipProvenance,
  MidiNote,
} from '../../../types/midiClip';
import type { ScoreData } from '../../../types/scoreClip';
import type {
  MotionColor,
  MotionLayerDefinition,
  ShapePrimitive,
} from '../../../types/motionDesign';
import type { Composition } from '../../mediaStore';
import type { CameraItem, MeshItem, MeshPrimitiveType, TextItem } from '../../mediaStore/types';
import type { CaptionClipActions } from './captionClipActionTypes';
import type { ClipSpeedActions } from './clipSpeedActionTypes';
import type { StoryboardClipActions } from './storyboardClipActionTypes';

export interface TextClipActions {
  addTextClip: (trackId: string, startTime: number, duration?: number, skipMediaItem?: boolean, mediaItem?: TextItem) => Promise<string | null>;
  updateTextProperties: (clipId: string, props: Partial<TextClipProperties>) => void;
  updateTextBounds: (clipId: string, updates: Partial<TextBoundsPath>) => void;
  updateTextBoundsVertex: (clipId: string, vertexId: string, updates: Partial<MaskVertex>, recordKeyframe?: boolean) => void;
  updateTextBoundsVertices: (clipId: string, vertexUpdates: Array<{ vertexId: string; updates: Partial<MaskVertex> }>, recordKeyframe?: boolean) => void;
}

export interface SolidClipActions {
  addSolidClip: (trackId: string, startTime: number, color?: string, duration?: number, skipMediaItem?: boolean, size?: import('../../../types').SolidClipSize) => string | null;
  updateSolidColor: (clipId: string, color: string) => void;
  /** Own pixel size of a solid, or null for the composition size. */
  updateSolidSize: (clipId: string, size: import('../../../types').SolidClipSize | null) => void;
}

export interface MidiClipActions {
  addMidiClip: (trackId: string, startTime: number, duration?: number) => string | null;
  addScoreClip: (trackId: string, startTime: number, duration?: number) => string | null;
  /**
   * Replace a score clip's notation data (issue #366). The score editor mutates
   * its own ScoreModel and commits whole-score snapshots through this action.
   * `captureHistory:false` during live drags; the final commit captures one
   * snapshot with `description` as the undo label (mirrors updateMidiNote).
   */
  updateScoreData: (
    clipId: string,
    scoreData: ScoreData,
    options?: { captureHistory?: boolean; description?: string },
  ) => void;
  renameMidiClip: (clipId: string, name: string) => void;
  clipRenameId: string | null;
  setClipRenameId: (clipId: string | null) => void;
  addMidiNote: (clipId: string, note: { pitch: number; start: number; duration: number; velocity?: number }) => string | null;
  /**
   * Batch-insert notes into a MIDI clip as a SINGLE undo step, returning the new
   * note ids in input order. Powers piano-roll paste/duplicate, where a per-note
   * addMidiNote loop would push N snapshots and need N undos.
   */
  addMidiNotes: (clipId: string, notes: { pitch: number; start: number; duration: number; velocity?: number }[]) => string[];
  updateMidiNote: (
    clipId: string,
    noteId: string,
    patch: Partial<Pick<MidiNote, 'pitch' | 'start' | 'duration' | 'velocity'>>,
    options?: { captureHistory?: boolean },
  ) => void;
  removeMidiNote: (clipId: string, noteId: string) => void;
  removeMidiNotes: (clipId: string, noteIds: string[]) => void;
  /** Replace a MIDI clip's whole automation object (issue #298). */
  setMidiClipAutomation: (clipId: string, automation: MidiClipAutomation | undefined) => void;
  /**
   * Replace the breakpoints of ONE automation lane (cutoff/mod/expression/
   * pitchBend). Empty/undefined `points` clears the lane. `captureHistory:false`
   * during live breakpoint drags; the final commit captures one snapshot (mirrors
   * updateMidiNote).
   */
  setMidiClipAutomationLane: (
    clipId: string,
    lane: keyof MidiClipAutomation,
    points: AutomationPoint[] | undefined,
    options?: { captureHistory?: boolean },
  ) => void;
  /**
   * Atomically materialize a provider-neutral music transcription as one GM
   * track/clip per detected instrument. Returns null when the source became
   * stale/locked or no valid notes remain; those cases do not mutate history.
   */
  commitMidiTranscription: (
    input: CommitMidiTranscriptionInput,
  ) => CommitMidiTranscriptionResult | null;
}

export interface MidiTranscriptionNoteInput {
  pitch: number;
  startTime: number;
  endTime: number;
  velocity?: number;
}

export interface MidiTranscriptionTrackInput {
  instrumentId: string;
  displayName?: string;
  gmProgram: number;
  isDrum?: boolean;
  notes: readonly MidiTranscriptionNoteInput[];
}

export interface CommitMidiTranscriptionInput {
  sourceClipId: string;
  sourceFingerprint: string;
  /** Processed clip/keyframe identity captured before inference for stale-result validation. */
  processingStateHash?: string;
  /** Current File identity captured before inference; used only for stale-result validation. */
  sourceFileKey?: string | null;
  tracks: readonly MidiTranscriptionTrackInput[];
  provenance?: MidiClipProvenance;
}

export interface CommitMidiTranscriptionResult {
  trackIds: string[];
  clipIds: string[];
}

export interface MathSceneClipActions {
  addMathSceneClip: (trackId: string, startTime: number, duration?: number, skipMediaItem?: boolean) => string | null;
  updateMathScene: (clipId: string, updater: (scene: MathSceneDefinition) => MathSceneDefinition) => void;
  addMathObject: (clipId: string, object: MathObject) => void;
  updateMathObject: (clipId: string, objectId: string, patch: Partial<MathObject>) => void;
  removeMathObject: (clipId: string, objectId: string) => void;
  updateMathParameter: (clipId: string, parameterId: string, patch: Partial<MathParameter>) => void;
}

export interface MotionShapeClipOptions {
  primitive?: ShapePrimitive;
  size?: { w: number; h: number };
  fillColor?: MotionColor;
  duration?: number;
  name?: string;
}

export interface MotionClipActions {
  addMotionShapeClip: (trackId: string, startTime: number, options?: MotionShapeClipOptions) => string | null;
  addMotionNullClip: (
    trackId: string,
    startTime: number,
    duration?: number,
    name?: string,
  ) => string | null;
  addMotionNullAndParentSelected: (
    trackId: string,
    timelineTime: number,
    selectedClipIds?: readonly string[],
    duration?: number,
  ) => string | null;
  addMotionAdjustmentClip: (trackId: string, startTime: number, duration?: number) => string | null;
  convertSolidToMotionShape: (clipId: string) => string | null;
  updateMotionLayer: (clipId: string, updater: (motion: MotionLayerDefinition) => MotionLayerDefinition) => void;
}

export interface MeshClipActions {
  addMeshClip: (trackId: string, startTime: number, meshType: MeshPrimitiveType, duration?: number, skipMediaItem?: boolean, mediaItem?: MeshItem) => string | null;
  updateText3DProperties: (clipId: string, props: Partial<Text3DProperties>) => void;
}

export interface CameraClipActions {
  addCameraClip: (trackId: string, startTime: number, duration?: number, skipMediaItem?: boolean, mediaItem?: CameraItem) => string | null;
}

export interface LightClipActions {
  addLightClip: (
    trackId: string,
    startTime: number,
    duration?: number,
    skipMediaItem?: boolean,
    lightSettings?: import('../../../types/light').LightClipSettings,
    mediaItemId?: string,
  ) => string | null;
}

export interface SplatEffectorClipActions {
  addSplatEffectorClip: (trackId: string, startTime: number, duration?: number, skipMediaItem?: boolean) => string | null;
}

export interface ClipEffectActions {
  addClipEffect: (clipId: string, effectType: string, options?: { /** Replaces the initial graph (a Look entry's stored, validated graph). */ operatorGraph?: Effect['operatorGraph']; /** Default params left out (an original analog graph never reads them). */ omitParams?: readonly string[] }) => string;
  removeClipEffect: (clipId: string, effectId: string) => void;
  updateClipEffect: (clipId: string, effectId: string, params: Partial<Effect['params']>) => void;
  setClipEffectEnabled: (clipId: string, effectId: string, enabled: boolean) => void;
  reorderClipEffect: (clipId: string, effectId: string, newIndex: number) => void;
  addClipAudioEffectInstance: (clipId: string, descriptorId: string) => string | null;
  removeClipAudioEffectInstance: (clipId: string, effectId: string) => void;
  updateClipAudioEffectInstance: (clipId: string, effectId: string, params: Partial<AudioEffectInstance['params']>) => void;
  setClipAudioEffectInstanceEnabled: (clipId: string, effectId: string, enabled: boolean) => void;
  reorderClipAudioEffectInstance: (clipId: string, effectId: string, newIndex: number) => void;
}

export interface ColorCorrectionActions {
  ensureColorCorrection: (clipId: string) => void;
  removeColorCorrection: (clipId: string) => void;
  updateColorCorrection: (clipId: string, updater: (current: ColorCorrectionState) => ColorCorrectionState) => void;
  setColorCorrectionStackIndex: (clipId: string, stackIndex: number) => void;
  setColorCorrectionEnabled: (clipId: string, enabled: boolean) => void;
  setColorViewMode: (clipId: string, viewMode: ColorViewMode) => void;
  setColorNodeDisplayMode: (clipId: string, mode: NonNullable<ColorCorrectionState['ui']['nodeDisplayMode']>) => void;
  setColorWorkspaceViewport: (clipId: string, viewport: NonNullable<ColorCorrectionState['ui']['workspaceViewport']>) => void;
  initializeColorNodeGraphLayout: (clipId: string, width: number, height: number, force?: boolean) => void;
  selectColorNode: (clipId: string, nodeId: string | undefined) => void;
  addColorNode: (clipId: string, type?: ColorNodeType) => string;
  removeColorNode: (clipId: string, nodeId: string) => void;
  moveColorNode: (clipId: string, nodeId: string, position: { x: number; y: number }) => void;
  connectColorNodes: (
    clipId: string,
    fromNodeId: string,
    toNodeId: string,
    fromPort?: string,
    toPort?: string,
  ) => void;
  removeColorEdge: (clipId: string, edgeId: string) => void;
  updateColorNodeParam: (clipId: string, versionId: string, nodeId: string, paramName: string, value: ColorParamValue) => void;
  setColorNodeEnabled: (clipId: string, nodeId: string, enabled: boolean) => void;
  renameColorNode: (clipId: string, nodeId: string, name: string) => void;
  resetColorNode: (clipId: string, nodeId: string) => void;
  resetColorNodeStackLayers: (clipId: string) => void;
  resetColorCorrection: (clipId: string) => void;
  duplicateColorVersion: (clipId: string) => string;
  deleteColorVersion: (clipId: string, versionId: string) => void;
  setActiveColorVersion: (clipId: string, versionId: string) => void;
  renameColorVersion: (clipId: string, versionId: string, name: string) => void;
  /** 'clip' keeps a node of a shared grade on this clip only; 'shared' gives it to every clip of the grade. */
  setColorNodeScope: (clipId: string, nodeId: string, scope: 'shared' | 'clip') => void;
}

export interface LinkedGroupActions {
  createLinkedGroup: (clipIds: string[], offsets: Map<string, number>) => void;
  unlinkGroup: (clipId: string) => void;
  linkClips: (clipIds: string[]) => void;
  unlinkClips: (clipIds: string[]) => void;
  syncClipsViaAudio: (
    clipIds: string[],
    masterClipId?: string,
    options?: {
      minConfidence?: import('../../../services/audioSync').AudioSyncConfidence;
      signal?: AbortSignal;
      onProgress?: import('../../../services/audioSync').TimelineAudioSyncOptions['onProgress'];
      /** Called with the reason whenever the sync resolves to null. */
      onRejected?: (reason: string) => void;
    },
  ) => Promise<import('../../../services/audioSync').TimelineAudioSyncReport | null>;
}

export interface MulticamActions {
  /** Turns the active composition into a multicam edit (one video track per camera). */
  enableMulticam: () => boolean;
  /** Multi Preview toggle: builds the multicam edit on first use, then turns cut mode on/off. */
  setMulticamActive: (active: boolean) => boolean;
  /** Shows camera `angleIndex`: a cut at the playhead while playing, the whole segment while paused. */
  switchMulticamAngle: (angleIndex: number, mode?: import('../../../services/multicam/multicamPlan').MulticamSwitchMode) => boolean;
}

export interface DownloadClipActions {
  addPendingDownloadClip: (trackId: string, startTime: number, videoId: string, title: string, thumbnail: string, estimatedDuration?: number) => string;
  updateDownloadProgress: (clipId: string, progress: number, speed?: string) => void;
  completeDownload: (clipId: string, file: File) => Promise<void>;
  setDownloadError: (clipId: string, error: string) => void;
}

export type ClipTransformUpdate = Omit<Partial<ClipTransform>, 'position' | 'anchor' | 'scale' | 'rotation'> & {
  position?: Partial<ClipTransform['position']>;
  anchor?: Partial<NonNullable<ClipTransform['anchor']>>;
  scale?: Partial<ClipTransform['scale']>;
  rotation?: Partial<ClipTransform['rotation']>;
};

export interface AddClipOptions {
  name?: string;
  is3D?: boolean;
  linkedAudioTrackId?: string;
  visualScaleMode?: 'fit' | 'fill' | 'stretch' | 'original';
  signalAssetId?: string;
  signalRefId?: string;
  signalRenderAdapterId?: string;
  source?: Partial<NonNullable<TimelineClip['source']>>;
}

export interface GenerateClipAudioAnalysisOptions {
  force?: boolean;
  previewOnly?: boolean;
  derivedOnly?: boolean;
}

export interface CoreClipActions extends ClipSpeedActions {
  addClip: (
    trackId: string,
    file: File,
    startTime: number,
    estimatedDuration?: number,
    mediaFileId?: string,
    mediaTypeOverride?: string,
    options?: AddClipOptions,
  ) => Promise<string | undefined>;
  addCompClip: (trackId: string, composition: Composition, startTime: number) => Promise<void>;
  replaceClipSource: (clipId: string, mediaFileId: string) => boolean;
  replaceClipSourceWithComposition: (clipId: string, compositionId: string) => Promise<boolean>;
  updateClip: (id: string, updates: Partial<TimelineClip>) => void;
  removeClip: (id: string) => void;
  moveClip: (id: string, newStartTime: number, newTrackId?: string, skipLinked?: boolean, skipGroup?: boolean, skipTrim?: boolean, excludeClipIds?: string[]) => void;
  trimClip: (id: string, inPoint: number, outPoint: number) => void;
  splitClip: (clipId: string, splitTime: number) => void;
  splitClipAtPlayhead: () => void;
  updateClipTransform: (id: string, transform: ClipTransformUpdate) => void;
  generateWaveformForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateProcessedWaveformForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateSpectrogramForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateLoudnessForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateBeatOnsetForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateFrequencyPhaseForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  generateAudioIntelligenceForClip: (clipId: string, options?: GenerateClipAudioAnalysisOptions) => Promise<void>;
  cancelAudioAnalysisForClip: (clipId: string) => void;
  setClipParent: (clipId: string, parentClipId: string | null) => void;
  getClipChildren: (clipId: string) => TimelineClip[];
  refreshCompClipNestedData: (sourceCompositionId: string) => Promise<void>;
  toggle3D: (clipId: string) => void;
}

export type ClipActions =
  CoreClipActions &
  TextClipActions &
  CaptionClipActions &
  SolidClipActions &
  StoryboardClipActions &
  MidiClipActions &
  MathSceneClipActions &
  MotionClipActions &
  MeshClipActions &
  CameraClipActions &
  LightClipActions &
  SplatEffectorClipActions &
  ClipEffectActions &
  ColorCorrectionActions &
  LinkedGroupActions &
  MulticamActions &
  DownloadClipActions;
