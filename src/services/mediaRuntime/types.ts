import type {
  DecodeSessionPolicy,
  MediaRuntimeKind,
  MediaSourceMetadata,
  RuntimeSourceId,
  RuntimeSessionKey,
} from './contracts';

export type {
  DecodeSessionPolicy,
  ExternalMediaAssetRef,
  MediaAssetFingerprint,
  MediaAssetRef,
  MediaAssetRefKind,
  MediaAssetRefOrigin,
  MediaFileAssetRef,
  MediaRuntimeKind,
  MediaRuntimeLease,
  MediaRuntimeLeaseStatus,
  MediaSourceMetadata,
  RuntimeSessionKey,
  RuntimeSourceId,
  SignalMediaAssetRef,
  TimelineSourceRef,
} from './contracts';

export interface RenderFrameSource {
  runtimeSourceId: RuntimeSourceId;
  runtimeSessionKey: RuntimeSessionKey;
  sourceTime: number;
  frameNumber?: number;
  mediaFileId?: string;
  kind: MediaRuntimeKind;
}

export interface MediaSourceRuntimeDescriptor {
  sourceId?: string;
  mediaFileId?: string;
  kind: MediaRuntimeKind;
  file?: File;
  fileName?: string;
  fileSize?: number;
  fileLastModified?: number;
  fileHash?: string;
  filePath?: string;
}

export interface FrameRequest {
  sourceId: string;
  sessionKey: string;
  sourceTime: number;
  frameNumber?: number;
  playbackMode: DecodeSessionPolicy;
  allowCache?: boolean;
  tolerateStaleFrame?: boolean;
}

export type RuntimeFrame = VideoFrame | ImageBitmap | null;

/** Backends that decode through a codec-specific provider. Add new codec backends here. */
export type CodecProviderBackend = 'turbores' | 'hap' | 'dxv' | 'mxf-avc' | 'mxf-libav' | 'hevc';

export type RuntimeFrameProviderBackend = 'webcodecs' | 'worker-webcodecs' | CodecProviderBackend;

export interface RuntimeFrameProvider {
  readonly backend?: RuntimeFrameProviderBackend;
  /**
   * Clones of this provider's frames the source runtime may keep for cache hits
   * (default 12). Hardware decoders hand out frames from a small surface pool:
   * every retained clone pins one, and an exhausted pool stops the decoder.
   */
  readonly frameCacheLimit?: number;
  currentTime: number;
  isPlaying: boolean;
  isFullMode(): boolean;
  isSimpleMode(): boolean;
  getCurrentFrame(): VideoFrame | null;
  getFrameRate?(): number;
  getPendingSeekTime?(): number | null;
  isSeeking?(): boolean;
  isDecodePending?(): boolean;
  hasFrame?(): boolean;
  hasBufferedFutureFrame?(minFrameDelta?: number): boolean;
  getDebugInfo?(): {
    codec: string;
    hwAccel: string;
    decodeQueueSize: number;
    samplesLoaded: number;
    sampleIndex: number;
    feedIndex?: number;
    frameBufferSize?: number;
    decoderState?: string | null;
    currentFrameTimestampSeconds?: number | null;
    pendingSeekKind?: string | null;
    pendingSeekTargetSeconds?: number | null;
    pendingSeekFeedEndIndex?: number | null;
    decodeErrorCount?: number;
    lastDecodeError?: string | null;
    decodedFrameCount?: number;
    lastDecodedFrameTimestampSeconds?: number | null;
    reverseFrameCacheSize?: number;
    lastSeekPlan?: {
      targetIndex: number;
      keyframeIndex: number;
      feedEndIndex: number;
      targetTimeSeconds: number;
      targetSampleTimeSeconds: number | null;
      keyframeTimeSeconds: number | null;
    } | null;
  } | null;
  advanceToTime?(timeSeconds: number): void;
  advanceReverseToTime?(timeSeconds: number): void;
  /** Resolve only after the exact requested frame is ready for deterministic export/tools. */
  seekExact?(timeSeconds: number): Promise<void>;
  /**
   * Cheapest nearby time to show as a thumbnail (long-GOP providers snap to the
   * previous key frame so a thumbnail costs one decode instead of a GOP).
   */
  getThumbnailSeekTime?(timeSeconds: number): number;
  /** Seconds between decoded thumbnails; skipped seconds reuse the previous image. */
  getThumbnailStrideSeconds?(durationSeconds: number): number;
  getSourceRotationDegrees?(): 0 | 90 | 180 | 270;
  seek(timeSeconds: number): void;
  scrubSeek?(timeSeconds: number): void;
  fastSeek?(timeSeconds: number): void;
  pause(): void;
  destroy?(): void;
}

export interface FrameHandle {
  sourceId: string;
  timestamp: number;
  frameNumber?: number;
  frame: RuntimeFrame;
  release(): void;
}

export interface DecodeSession {
  key: string;
  sourceId: string;
  ownerId?: string;
  policy: DecodeSessionPolicy;
  currentTime: number;
  createdAt: number;
  lastAccessedAt: number;
  frameProvider?: RuntimeFrameProvider | null;
  currentFrameTimestamp?: number | null;
  touch(time?: number): void;
  dispose(): void;
}

export interface MediaSourceRuntime {
  sourceId: string;
  descriptor: MediaSourceRuntimeDescriptor;
  metadata: MediaSourceMetadata;
  frameCache: Map<string, FrameHandle>;
  retain(ownerId: string): number;
  release(ownerId: string): number;
  ownerCount(): number;
  getSession(
    key: string,
    options?: {
      ownerId?: string;
      policy?: DecodeSessionPolicy;
    }
  ): DecodeSession;
  peekSession(key: string): DecodeSession | null;
  setSessionFrameProvider(
    key: string,
    provider: RuntimeFrameProvider | null,
    options?: {
      ownsProvider?: boolean;
      onDispose?: () => void;
    }
  ): DecodeSession | null;
  getSessionFrameProvider(key: string): RuntimeFrameProvider | null;
  updateSessionTime(key: string, time: number): DecodeSession | null;
  cacheFrame(
    request: Pick<FrameRequest, 'sourceTime' | 'frameNumber'>,
    frame: RuntimeFrame,
    options?: {
      timestamp?: number;
      /** Upper bound of cached clones for this source (see RuntimeFrameProvider.frameCacheLimit). */
      limit?: number;
    }
  ): FrameHandle | null;
  getFrameSync(request: FrameRequest): FrameHandle | null;
  releaseSession(key: string): void;
  getFrame(request: FrameRequest): Promise<FrameHandle | null>;
  updateDescriptor(partial: Partial<MediaSourceRuntimeDescriptor>): void;
  updateMetadata(partial: Partial<MediaSourceMetadata>): void;
  dispose(): void;
}

export interface MediaRuntimeRegistry {
  resolveSourceId(descriptor: MediaSourceRuntimeDescriptor): string | null;
  /** Drops the decoders and cached frames of one media file; they are re-created on demand. */
  resetMediaDecoders(mediaFileId: string): number;
  retainRuntime(
    descriptor: MediaSourceRuntimeDescriptor,
    ownerId: string
  ): MediaSourceRuntime | null;
  getRuntime(sourceId: string): MediaSourceRuntime | null;
  getSession(sourceId: string, sessionKey: string): DecodeSession | null;
  setSessionFrameProvider(
    sourceId: string,
    sessionKey: string,
    provider: RuntimeFrameProvider | null,
    options?: {
      ownsProvider?: boolean;
      onDispose?: () => void;
    }
  ): DecodeSession | null;
  updateSessionTime(sourceId: string, sessionKey: string, time: number): DecodeSession | null;
  releaseSession(sourceId: string, sessionKey: string): void;
  releaseRuntime(sourceId: string, ownerId: string): void;
  releaseClip(clipId: string, sourceId?: string, sessionKey?: string): void;
  listRuntimes(): MediaSourceRuntime[];
  clear(): void;
}
