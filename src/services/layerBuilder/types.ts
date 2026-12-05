// LayerBuilder Types - Shared interfaces for the layerBuilder module

import type {
  TimelineClip,
  TimelineTrack,
  Effect,
  MasterAudioState,
  RuntimeColorGrade,
  AnimatableProperty,
  Keyframe,
  ClipCustomNodeParamValue,
  ClipTransform,
  TextBoundsPath,
} from '../../types';
import type { LightClipSettings } from '../../types/light';
import type { VectorAnimationClipSettings } from '../../types/vectorAnimation';
import type { Composition, MediaFile } from '../../stores/mediaStore/types';
import type { TimelineLayerTransformPreview } from '../../stores/timeline/storeTypes/toolTypes';
import type { AudioRouteEffectSettings, LiveAudioRouteProcessor } from '../audio/audioGraphRouteSettings';

/**
 * Clip time calculation result - memoized per clip per frame
 */
export interface ClipTimeInfo {
  clipLocalTime: number;
  sourceTime: number;
  clipTime: number;
  visualClipLocalTime: number;
  visualSourceTime: number;
  visualClipTime: number;
  isHold: boolean;
  sourceRate: number;
  speed: number;
  absSpeed: number;
}

/**
 * Frame context - computed once per frame, passed to all methods
 * Eliminates duplicate store reads and array filtering
 */
export interface FrameContext {
  maskEditPreview?: import('../../stores/timeline/maskEditPreview').TimelineMaskEditPreview | null;
  // Raw store data
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  /** Track groups of the active composition (free-run groups, see services/freeRun). */
  trackGroups?: readonly import('../../types/trackGroup').TimelineTrackGroup[];
  /** Derived context of free-running content: plays while the timeline may be paused. */
  freeRunning?: boolean;
  isPlaying: boolean;
  isDraggingPlayhead: boolean;
  hasClipDragPreview: boolean;
  layerTransformPreview: TimelineLayerTransformPreview | null;
  playheadPosition: number;
  playbackSpeed: number;
  masterAudioState?: MasterAudioState;
  activeCompId: string;
  proxyEnabled: boolean;

  // Store functions
  getInterpolatedTransform: (clipId: string, localTime: number) => ClipTransform;
  getInterpolatedEffects: (clipId: string, localTime: number) => Effect[];
  getInterpolatedNodeGraphParams: (clipId: string, nodeId: string, localTime: number) => Record<string, ClipCustomNodeParamValue>;
  getInterpolatedColorCorrection: (clipId: string, localTime: number) => RuntimeColorGrade | undefined;
  getInterpolatedVectorAnimationSettings: (clipId: string, localTime: number) => VectorAnimationClipSettings;
  getInterpolatedTextBounds: (clipId: string, localTime: number) => TextBoundsPath | undefined;
  getInterpolatedLightSettings: (clipId: string, localTime: number) => LightClipSettings;
  getInterpolatedSpeed: (clipId: string, localTime: number) => number;
  getSourceTimeForClip: (clipId: string, localTime: number) => number;
  hasKeyframes: (clipId: string, property?: AnimatableProperty) => boolean;
  getClipKeyframes?: (clipId: string) => readonly Keyframe[];

  // Timing
  now: number;
  frameNumber: number;
  frameRate?: number;
  visualPlayheadPosition?: number;

  // Pre-computed track data (lazy, cached via getters)
  videoTracks: TimelineTrack[];
  audioTracks: TimelineTrack[];
  visibleVideoTrackIds: Set<string>;
  /** Visible tracks minus those hidden beneath a lasting opaque full-frame track (render/decode only). */
  renderVisibleVideoTrackIds?: Set<string>;
  unmutedAudioTrackIds: Set<string>;
  anyVideoSolo: boolean;
  anyAudioSolo: boolean;

  // Pre-computed clip data (lazy, cached via getters)
  clipsAtTime: TimelineClip[];
  clipsByTrackId: Map<string, TimelineClip>;

  // Media lookups (lazy, cached via getters)
  mediaFiles: MediaFile[];
  mediaFileById: Map<string, MediaFile>;
  mediaFileByName: Map<string, MediaFile>;
  compositionById: Map<string, Composition>;
}

/**
 * Audio sync state - tracks playing audio and master clock
 */
export interface AudioSyncState {
  audioPlayingCount: number;
  maxAudioDrift: number;
  hasAudioError: boolean;
  masterSet: boolean;
}

/**
 * Audio sync target - unified interface for all audio sources
 */
export interface AudioSyncTarget {
  element: HTMLAudioElement | HTMLVideoElement;
  clip: TimelineClip;
  clipTime: number;
  absSpeed: number;
  isMuted: boolean;
  canBeMaster: boolean;
  type: 'audioTrack' | 'stemAudioTrack' | 'audioProxy' | 'videoElement' | 'mixdown';
  volume?: number; // 0-2, from audio-volume effect (default 1)
  eqGains?: number[]; // 10-band EQ gains in dB, from audio-eq effect
  pan?: number; // Stereo pan -1..1, from track audio graph
  processors?: LiveAudioRouteProcessor[]; // Browser-supported live processors from clip/track audio FX
  masterRoute?: AudioRouteEffectSettings; // Runtime master bus FX/fader, applied after track metering
  meterTrackId?: string; // Runtime-only track meter destination
}

/**
 * Cached transform data for object reuse
 */
export interface CachedTransform {
  position: { x: number; y: number; z: number };
  anchor: { x: number; y: number; z: number };
  scale: { x: number; y: number; z?: number };
  rotation: { x: number; y: number; z: number };
  opacity: number;
  blendMode: string;
  sourceRef: unknown; // Reference to detect changes
}

/**
 * Native decoder seek state
 */
export interface NativeDecoderState {
  lastSeekTime: number;
  lastSeekFrame: number;
  isPending: boolean;
}

/**
 * Constants for the layer builder
 */
export const LAYER_BUILDER_CONSTANTS = {
  // Frame rate for playhead quantization
  FRAME_RATE: 30,

  // Native decoder throttling
  NATIVE_SEEK_THROTTLE_MS: 16,

  // Audio sync interval
  AUDIO_SYNC_INTERVAL: 50,

  // Lookahead for nested comp preloading
  LOOKAHEAD_INTERVAL: 100,
  LOOKAHEAD_SECONDS: 3.0,

  // Scrubbing
  SCRUB_AUDIO_DURATION: 150,
  SCRUB_TRIGGER_INTERVAL: 30,

  // Cache limits
  MAX_CLIP_TIME_CACHE: 100,
  MAX_TRANSFORM_CACHE: 50,
} as const;
