// Export-related types and interfaces

import type { TimelineClip, TimelineTrack } from '../../stores/timeline/types';
import type { ActiveTransitionPlan } from '../../stores/timeline/editOperations/transitionPlanner';
import type { Composition, MediaFile } from '../../stores/mediaStore/types';
import type { BlendMode, ClipTransform, Effect, RuntimeColorGrade, TextBoundsPath } from '../../types';
import type { VectorAnimationClipSettings } from '../../types/vectorAnimation';
import type { LightClipSettings } from '../../types/light';
import type { WebCodecsPlayer } from '../WebCodecsPlayer';
import type { RuntimeFrameProvider } from '../../services/mediaRuntime/types';
import type { ExportRenderFrameDecorator } from './ExportRenderSessionImpl';

// ============ VIDEO CODECS ============

export type VideoCodec = 'h264' | 'h265' | 'vp9' | 'av1';
export type ContainerFormat = 'mp4' | 'webm';
export type ExportMode = 'fast' | 'precise';

// ============ EXPORT SETTINGS ============

export interface ExportSettings {
  width: number;
  height: number;
  fps: number;
  codec: VideoCodec;
  container: ContainerFormat;
  bitrate: number;
  rateControl?: 'vbr' | 'cbr';
  startTime: number;
  endTime: number;
  // Audio settings
  includeAudio?: boolean;
  audioSampleRate?: 44100 | 48000;
  audioBitrate?: number;  // Requested bitrate; defaults to browser-compatible 192 kbps
  normalizeAudio?: boolean;
  // Export mode
  exportMode?: ExportMode;  // 'fast' = strict WebCodecs, 'precise' = explicit HTMLVideoElement
  // Alpha channel
  stackedAlpha?: boolean;  // Export as double-height video with RGB top / alpha-as-luma bottom
  /** Scene render quality (path traced samples, denoise, time limit); absent keeps the preview engine. */
  renderQuality?: import('../../types/renderSettings').ExportRenderQuality;
}

export interface FullExportSettings extends ExportSettings {
  filename?: string;
  frameDecorator?: ExportRenderFrameDecorator;
}

// ============ PROGRESS ============

export interface ExportProgress {
  phase: 'video' | 'audio' | 'muxing';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  estimatedTimeRemaining: number;
  currentTime: number;
  audioPhase?: 'extracting' | 'processing' | 'effects' | 'mixing' | 'encoding' | 'complete';
  audioPercent?: number;
  /** Path traced export: the current frame's sampling (frame i/N -> sample s/S -> denoise -> encode). */
  frameSampling?: ExportFrameSampling;
}

export interface ExportFrameSampling {
  stage: 'sampling' | 'denoising' | 'encoding';
  samples: number;
  targetSamples: number;
  denoiseEnabled?: boolean;
}

// ============ INTERNAL STATE ============

export interface ExportClipState {
  clipId: string;
  /** Backend-neutral decoded-frame source used by WebCodecs and TurboRes export. */
  frameProvider?: RuntimeFrameProvider | null;
  webCodecsPlayer: WebCodecsPlayer | null;
  lastSampleIndex: number;
  isSequential: boolean; // true if using sequential decoding
  runtimeSource?: TimelineClip['source'];
  runtimeOwnerId?: string;
  preciseVideoElement?: HTMLVideoElement | null;
  preciseVideoObjectUrl?: string | null;
  hasDedicatedPreciseVideoElement?: boolean;
  exportImageElement?: HTMLImageElement | null;
  /** Why the image could not be prepared; the frame that needs it fails with this reason. */
  exportImageFailure?: string;
  exportImageObjectUrl?: string | null;
  hasDedicatedExportImageElement?: boolean;
  /**
   * Codec-provider clips start their decoder only when the export reaches them and release it once
   * they are no longer rendered, so a show with hundreds of cuts stays within the export's frame
   * provider budget (24); preparing all of them up front failed at the 25th (2026-11-17).
   */
  lazyFrameProvider?: {
    start: () => Promise<void>;
    release: () => void;
    pending?: Promise<void> | null;
    /** Returns the clip's runtime-binding reservation in the export run's session budget. */
    releaseAdmission?: (() => void) | null;
  };
}

// ============ PRESETS ============

export interface ResolutionPreset {
  label: string;
  width: number;
  height: number;
}

export interface FrameRatePreset {
  label: string;
  fps: number;
}

export interface ContainerFormatOption {
  id: ContainerFormat;
  label: string;
  extension: string;
}

export interface VideoCodecOption {
  id: VideoCodec;
  label: string;
  description: string;
}

// ============ LAYER BUILDING ============

export interface LayerTransformData {
  position: { x: number; y: number; z: number };
  scale: { x: number; y: number; z?: number };
  rotation: { x: number; y: number; z: number };
  opacity: number;
  blendMode: string;
}

export interface BaseLayerProps {
  id: string;
  name: string;
  sourceClipId: string;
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
}

// ============ FRAME CONTEXT (Performance Optimization) ============

/**
 * Cached context for a single frame - avoids repeated getState() calls.
 * Create once per frame, pass to all functions.
 */
export interface FrameContext {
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

// ============ FPS-BASED CONSTANTS ============

/**
 * Get frame tolerance in microseconds based on fps.
 * Uses 1.5 frame duration for tolerance.
 */
export function getFrameTolerance(fps: number): number {
  return Math.round((1_000_000 / fps) * 1.5);
}

/**
 * Get keyframe interval (frames between keyframes).
 * Default: 1 keyframe per second.
 */
export function getKeyframeInterval(fps: number): number {
  return Math.round(fps);
}
