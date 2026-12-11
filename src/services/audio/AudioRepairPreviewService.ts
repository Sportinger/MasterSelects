import { AudioExtractor, audioExtractor } from '../../engine/audio/AudioExtractor';
import type { ClipAudioEditOperation, TimelineClip } from '../../types';
import { Logger } from '../logger';
import type { MediaRuntimeLease, RuntimeSourceId } from '../mediaRuntime/contracts';
import {
  mediaRuntimeScrubAudioLeaseOwner,
  toScrubAudioRuntimeSourceId,
  type ScrubAudioContextRuntimeHandles,
} from '../mediaRuntime/scrubAudioLeases';
import { ClipAudioRenderService, type ClipAudioRenderProgress } from './ClipAudioRenderService';
import {
  createAudioRepairSuggestionOperation,
  getClipAudioSourceRange,
  type AudioRepairSuggestionOperationInput,
} from './audioRepairSuggestionOperations';
import { t, formatNumber } from '../../i18n';

const log = Logger.create('AudioRepairPreview');
const DEFAULT_PREVIEW_SECONDS = 8;

type AudioContextConstructor = new () => AudioContext;

export type AudioRepairPreviewPhase = 'rendering' | 'playing' | 'stopped' | 'error';

export interface AudioRepairPreviewStatus {
  phase: AudioRepairPreviewPhase;
  suggestionId: string;
  message?: string;
  progress?: ClipAudioRenderProgress;
}

export interface AudioRepairPreviewRequest {
  clip: TimelineClip;
  suggestion: AudioRepairSuggestionOperationInput;
  timelineTime?: number;
  maxDurationSeconds?: number;
  onStatus?: (status: AudioRepairPreviewStatus) => void;
}

export interface AudioRepairPreviewServiceOptions {
  extractor?: Pick<AudioExtractor, 'extractAudio'>;
  clipAudioRenderer?: Pick<ClipAudioRenderService, 'render'>;
  createAudioContext?: () => AudioContext;
}

interface ActivePreview {
  token: number;
  contextLease?: MediaRuntimeLease<ScrubAudioContextRuntimeHandles>;
  source?: AudioBufferSourceNode;
  stopped: boolean;
}

function getAudioContextConstructor(): AudioContextConstructor {
  const maybeWindow = globalThis as typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor;
  };
  const ctor = globalThis.AudioContext ?? maybeWindow.webkitAudioContext;
  if (!ctor) {
    throw new Error('AudioContext is required for audio repair preview.');
  }
  return ctor;
}

function getClipMediaFileId(clip: TimelineClip): string | undefined {
  return clip.source?.mediaFileId ?? clip.mediaFileId;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function timelineTimeToSourceTime(clip: TimelineClip, timelineTime: number): number {
  const clipDuration = Math.max(0.001, clip.duration);
  const timelineRatio = clamp((timelineTime - clip.startTime) / clipDuration, 0, 1);
  const sourceRange = getClipAudioSourceRange(clip);
  const sourceSpan = Math.max(0.001, sourceRange.end - sourceRange.start);
  return clip.reversed
    ? sourceRange.end - timelineRatio * sourceSpan
    : sourceRange.start + timelineRatio * sourceSpan;
}

function getPreviewSourceRange(
  clip: TimelineClip,
  timelineTime: number | undefined,
  maxDurationSeconds: number,
): { start: number; end: number } {
  const sourceRange = getClipAudioSourceRange(clip);
  const duration = Math.min(maxDurationSeconds, Math.max(0.001, sourceRange.end - sourceRange.start));
  if (duration >= sourceRange.end - sourceRange.start - 0.0005) {
    return sourceRange;
  }

  const anchor = typeof timelineTime === 'number' &&
    timelineTime >= clip.startTime &&
    timelineTime <= clip.startTime + clip.duration
    ? timelineTimeToSourceTime(clip, timelineTime)
    : sourceRange.start;
  const start = clamp(anchor, sourceRange.start, Math.max(sourceRange.start, sourceRange.end - duration));
  return {
    start,
    end: Math.min(sourceRange.end, start + duration),
  };
}

function createPreviewClip(
  clip: TimelineClip,
  operation: ClipAudioEditOperation,
  previewRange: { start: number; end: number },
): TimelineClip {
  const previewDuration = Math.max(0.001, previewRange.end - previewRange.start);
  return {
    ...clip,
    startTime: 0,
    duration: previewDuration,
    inPoint: previewRange.start,
    outPoint: previewRange.end,
    audioState: {
      ...(clip.audioState ?? {}),
      muted: false,
      editStack: [
        ...(clip.audioState?.editStack ?? []),
        operation,
      ],
    },
  };
}

export class AudioRepairPreviewService {
  private readonly extractor: Pick<AudioExtractor, 'extractAudio'>;
  private readonly clipAudioRenderer: Pick<ClipAudioRenderService, 'render'>;
  private readonly createAudioContext: () => AudioContext;
  private activePreview: ActivePreview | null = null;
  private sequence = 0;

  constructor(options: AudioRepairPreviewServiceOptions = {}) {
    this.extractor = options.extractor ?? audioExtractor;
    this.clipAudioRenderer = options.clipAudioRenderer ?? new ClipAudioRenderService();
    this.createAudioContext = options.createAudioContext ?? (() => new (getAudioContextConstructor())());
  }

  async preview(request: AudioRepairPreviewRequest): Promise<void> {
    this.stop();

    const maxDurationSeconds = Math.max(0.25, request.maxDurationSeconds ?? DEFAULT_PREVIEW_SECONDS);
    const operation = createAudioRepairSuggestionOperation(request.clip, request.suggestion, {
      id: `repair-preview:${request.suggestion.id}`,
      createdAt: Date.now(),
    });
    if (!operation) {
      throw new Error('Cannot preview an empty audio repair range.');
    }

    const active: ActivePreview = {
      token: this.sequence + 1,
      stopped: false,
    };
    this.sequence = active.token;
    this.activePreview = active;

    request.onStatus?.({
      phase: 'rendering',
      suggestionId: request.suggestion.id,
      message: t('Rendering repair preview'),
    });

    try {
      const sourceBuffer = await this.extractor.extractAudio(
        request.clip.file,
        getClipMediaFileId(request.clip) ?? request.clip.id,
      );
      if (this.activePreview !== active || active.stopped) return;

      const previewRange = getPreviewSourceRange(request.clip, request.timelineTime, maxDurationSeconds);
      const previewClip = createPreviewClip(request.clip, operation, previewRange);
      const rendered = await this.clipAudioRenderer.render({
        clip: previewClip,
        sourceBuffer,
        onProgress: progress => request.onStatus?.({
          phase: 'rendering',
          suggestionId: request.suggestion.id,
          progress,
          message: progress.message,
        }),
      });
      if (this.activePreview !== active || active.stopped) return;

      await this.playRenderedBuffer(active, rendered.buffer, request);
    } catch (error) {
      if (this.activePreview === active && !active.stopped) {
        request.onStatus?.({
          phase: 'error',
          suggestionId: request.suggestion.id,
          message: error instanceof Error ? error.message : t('Audio repair preview failed'),
        });
        log.warn('Audio repair preview failed', { clipId: request.clip.id, error });
        this.stop();
      }
      throw error;
    }
  }

  stop(): void {
    const active = this.activePreview;
    if (!active) return;

    active.stopped = true;
    try {
      active.source?.stop();
    } catch {
      // Source may already be stopped by onended.
    }
    try {
      active.source?.disconnect();
    } catch {
      // Source may already be disconnected by the browser.
    }
    this.releasePlaybackContext(active, 'audio-repair-preview:stop');
    this.activePreview = null;
  }

  private getPlaybackContextRuntimeSourceId(): RuntimeSourceId {
    return toScrubAudioRuntimeSourceId('audio-repair-preview', 'playback-context');
  }

  private acquirePlaybackContext(active: ActivePreview): AudioContext {
    const lease = mediaRuntimeScrubAudioLeaseOwner.acquireAudioContext({
      runtimeSourceId: this.getPlaybackContextRuntimeSourceId(),
      ownerId: 'audio-repair-preview:playback-context',
      policy: 'interactive',
      createContext: this.createAudioContext,
    });
    const context = lease.getRuntimeHandles()?.context;
    if (!context) {
      lease.release('audio-repair-preview:missing-context');
      throw new Error('Audio repair preview context lease did not acquire a context');
    }
    active.contextLease = lease;
    return context;
  }

  private releasePlaybackContext(active: ActivePreview, reason: string): void {
    active.contextLease?.release(reason);
    active.contextLease = undefined;
  }

  private disconnectSource(active: ActivePreview, source: AudioBufferSourceNode): void {
    if (active.source === source) {
      active.source = undefined;
    }
    try {
      source.disconnect();
    } catch {
      // Source may already be disconnected by the browser.
    }
  }

  private async playRenderedBuffer(
    active: ActivePreview,
    buffer: AudioBuffer,
    request: AudioRepairPreviewRequest,
  ): Promise<void> {
    try {
      const context = this.acquirePlaybackContext(active);
      if (context.state === 'suspended') {
        await context.resume();
      }
      if (this.activePreview !== active || active.stopped) {
        this.releasePlaybackContext(active, 'audio-repair-preview:cancelled-before-start');
        return;
      }

      const source = context.createBufferSource();
      active.source = source;
      source.buffer = buffer;
      source.connect(context.destination);

      const playbackDuration = Math.min(buffer.duration, request.maxDurationSeconds ?? DEFAULT_PREVIEW_SECONDS);

      request.onStatus?.({
        phase: 'playing',
        suggestionId: request.suggestion.id,
        message: t('Playing {seconds}s preview', { seconds: formatNumber(playbackDuration, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }),
      });

      await new Promise<void>((resolve, reject) => {
        source.onended = () => {
          if (this.activePreview === active) {
            this.activePreview = null;
          }
          active.stopped = true;
          this.disconnectSource(active, source);
          this.releasePlaybackContext(active, 'audio-repair-preview:ended');
          request.onStatus?.({
            phase: 'stopped',
            suggestionId: request.suggestion.id,
            message: t('Preview stopped'),
          });
          resolve();
        };
        try {
          source.start(0, 0, playbackDuration);
        } catch (error) {
          source.onended = null;
          this.disconnectSource(active, source);
          reject(error);
        }
      });
    } catch (error) {
      if (active.source) {
        this.disconnectSource(active, active.source);
      }
      this.releasePlaybackContext(active, 'audio-repair-preview:error');
      throw error;
    }
  }
}

export const audioRepairPreviewService = new AudioRepairPreviewService();
