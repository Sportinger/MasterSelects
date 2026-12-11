import type { TimelineClip, TimelineTrack } from '../../../stores/timeline/types';
import type { ActiveTransitionPlan } from '../../../stores/timeline/editOperations/transitionPlanner';
import type { Composition, MediaFile } from '../../../stores/mediaStore/types';
import type { BlendMode } from '../../../types/blendMode';
import type { RuntimeColorGrade } from '../../../types/colorCorrection';
import type { Effect } from '../../../types/effects';
import type { ClipMask } from '../../../types/masks';
import type { LayerSourceRect, TransitionRenderState } from '../../../types/layers';
import type { TextBoundsPath } from '../../../types/masks';
import type { ClipTransform } from '../../../types/timelineCore';
import type { VectorAnimationClipSettings } from '../../../types/vectorAnimation';
import type { LightClipSettings } from '../../../types/light';
import type { WebCodecsPlayer } from '../../WebCodecsPlayer';
import type { RuntimeFrameProvider } from '../../../services/mediaRuntime/types';

export interface ExportClipStateLike {
  clipId: string;
  frameProvider?: RuntimeFrameProvider | null;
  webCodecsPlayer: WebCodecsPlayer | null;
  lastSampleIndex: number;
  isSequential: boolean;
  preciseVideoElement?: HTMLVideoElement | null;
  exportImageElement?: HTMLImageElement | null;
  /** Why the image could not be prepared; the frame that needs it fails with this reason. */
  exportImageFailure?: string;
}

export interface BaseLayerPropsLike {
  sharedSceneGraph?: import('../../../types/operatorGraph').SceneOperatorGraph;
  sharedSceneTime?: number;
  sharedSceneTransform?: import('../../../types/timelineCore').ClipTransform;
  sceneGraphOutputSelection?: { include?: string[]; exclude?: string[] };
  sceneGraph?: import('../../../types/operatorGraph').SceneOperatorGraph;
  id: string;
  name: string;
  sourceClipId: string;
  temporalSource?: import('../../../effects/time/temporalClipSource').TemporalClipSource;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  effects: Effect[];
  colorCorrection?: RuntimeColorGrade;
  position: { x: number; y: number; z: number };
  scale: { x: number; y: number; z?: number };
  rotation: { x: number; y: number; z: number };
  maskClipId?: string;
  maskInvert?: boolean;
  masks?: ClipMask[];
  sourceRect?: LayerSourceRect;
  transitionRender?: TransitionRenderState;
  is3D?: boolean;
}

export interface FrameContextLike {
  time: number;
  fps: number;
  frameTolerance: number;
  outputWidth?: number;
  outputHeight?: number;
  /** Pixel size of the exported composition; parent rotation is rigid in it. */
  compositionSize?: { width: number; height: number };
  clipsAtTime: TimelineClip[];
  renderClipsAtTime?: TimelineClip[];
  compositionClips?: readonly TimelineClip[];
  trackMap: Map<string, TimelineTrack>;
  clipsByTrack: Map<string, TimelineClip>;
  transitionParticipantsByTrack?: Map<string, ActiveTransitionPlan>;
  mediaFiles?: MediaFile[];
  mediaCompositions?: Composition[];
  getInterpolatedTransform: (clipId: string, localTime: number) => ClipTransform;
  getInterpolatedEffects: (clipId: string, localTime: number) => Effect[];
  getInterpolatedColorCorrection: (clipId: string, localTime: number) => RuntimeColorGrade | undefined;
  getInterpolatedVectorAnimationSettings: (clipId: string, localTime: number) => VectorAnimationClipSettings;
  getInterpolatedTextBounds: (clipId: string, localTime: number) => TextBoundsPath | undefined;
  getInterpolatedLightSettings?: (clipId: string, localTime: number) => LightClipSettings;
  getSourceTimeForClip: (clipId: string, localTime: number) => number;
  getInterpolatedSpeed: (clipId: string, localTime: number) => number;
}
