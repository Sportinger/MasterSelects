/**
 * AudioEncoder - Encode AudioBuffer to AAC or Opus using WebCodecs
 *
 * Features:
 * - AAC-LC encoding via WebCodecs AudioEncoder (MP4 container)
 * - Opus encoding as fallback for Linux (WebM container)
 * - Chunked encoding for memory efficiency
 * - Progress callbacks
 * - Automatic codec selection based on browser support
 */

import { Logger } from '../../services/logger';
import { t } from '../../i18n';

const log = Logger.create('AudioEncoder');

export type AudioCodec = 'aac' | 'opus';

export const DEFAULT_AUDIO_BITRATE = 192_000;

// Chromium's platform AAC encoder currently accepts these discrete bitrates.
// Keep the requested bitrate first so browsers with broader AAC support can
// still honor it, then fall back to the portable Chromium values.
export const CHROMIUM_AAC_BITRATES = [192_000, 160_000, 128_000, 96_000] as const;

export function getChromiumCompatibleAACBitrate(requestedBitrate: number): number {
  const requested = Number.isFinite(requestedBitrate) && requestedBitrate > 0
    ? Math.round(requestedBitrate)
    : DEFAULT_AUDIO_BITRATE;

  return CHROMIUM_AAC_BITRATES.reduce((closest, candidate) => (
    Math.abs(candidate - requested) < Math.abs(closest - requested) ? candidate : closest
  ));
}

export function getWebCodecsAudioBitrateCandidates(codec: AudioCodec, requestedBitrate: number): number[] {
  const requested = Number.isFinite(requestedBitrate) && requestedBitrate > 0
    ? Math.round(requestedBitrate)
    : DEFAULT_AUDIO_BITRATE;

  if (codec === 'opus') {
    return [Math.min(requested, 192_000)];
  }

  return [...new Set([
    requested,
    getChromiumCompatibleAACBitrate(requested),
    ...CHROMIUM_AAC_BITRATES,
  ])];
}

export interface AudioEncoderSettings {
  sampleRate: number;      // 44100 or 48000
  numberOfChannels: number; // 1 or 2
  bitrate: number;         // Requested bitrate; the runtime may select a supported fallback
  codec?: AudioCodec;      // 'aac' or 'opus' (auto-detected if not specified)
}

export interface EncodedAudioResult {
  chunks: EncodedAudioChunk[];
  metadata: EncodedAudioChunkMetadata[];
  duration: number;
  settings: AudioEncoderSettings;
  codec: AudioCodec;
  codecString: string; // e.g. 'mp4a.40.2' or 'opus'
}

export type AudioEncoderProgressCallback = (progress: {
  encodedSamples: number;
  totalSamples: number;
  percent: number;
}) => void;

export type AudioEncoderCancelPredicate = () => boolean;

export class AudioEncoderWrapper {
  private encoder: AudioEncoder | null = null;
  private settings: AudioEncoderSettings;
  private chunks: EncodedAudioChunk[] = [];
  private metadata: EncodedAudioChunkMetadata[] = [];
  private encodedSamples = 0;
  private isClosed = false;
  private onProgress: AudioEncoderProgressCallback | null = null;
  private totalSamples = 0;
  private activeCodec: AudioCodec = 'aac';
  private activeCodecString: string = 'mp4a.40.2';
  private isCancelled = false;

  constructor(settings: AudioEncoderSettings) {
    this.settings = {
      sampleRate: settings.sampleRate || 48000,
      numberOfChannels: settings.numberOfChannels || 2,
      bitrate: settings.bitrate || DEFAULT_AUDIO_BITRATE,
      codec: settings.codec, // Can be undefined for auto-detect
    };
  }

  /**
   * Check if any audio encoding is supported (AAC or Opus)
   */
  static async isSupported(): Promise<boolean> {
    const result = await AudioEncoderWrapper.detectSupportedCodec();
    return result !== null;
  }

  /**
   * Check if AAC encoding is supported
   */
  static async isAACSupported(settings: Partial<AudioEncoderSettings> = {}): Promise<boolean> {
    if (!('AudioEncoder' in window)) {
      log.debug('AudioEncoder not in window');
      return false;
    }

    try {
      for (const bitrate of getWebCodecsAudioBitrateCandidates(
        'aac',
        settings.bitrate ?? DEFAULT_AUDIO_BITRATE
      )) {
        const config = {
          codec: 'mp4a.40.2', // AAC-LC
          sampleRate: settings.sampleRate ?? 48000,
          numberOfChannels: settings.numberOfChannels ?? 2,
          bitrate,
        };
        log.debug('Checking AAC support with config:', config);
        const support = await AudioEncoder.isConfigSupported(config);
        log.debug('AAC support result:', support);
        if (support.supported === true) return true;
      }
      return false;
    } catch (e) {
      log.error('AAC support check error:', e);
      return false;
    }
  }

  /**
   * Check if Opus encoding is supported
   */
  static async isOpusSupported(settings: Partial<AudioEncoderSettings> = {}): Promise<boolean> {
    if (!('AudioEncoder' in window)) {
      return false;
    }

    try {
      for (const bitrate of getWebCodecsAudioBitrateCandidates(
        'opus',
        settings.bitrate ?? 128_000
      )) {
        const support = await AudioEncoder.isConfigSupported({
          codec: 'opus',
          sampleRate: settings.sampleRate ?? 48000,
          numberOfChannels: settings.numberOfChannels ?? 2,
          bitrate,
        });
        if (support.supported === true) return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Detect which codec is supported (prefers AAC, falls back to Opus)
   */
  static async detectSupportedCodec(settings: Partial<AudioEncoderSettings> = {}): Promise<{ codec: AudioCodec; codecString: string } | null> {
    if (await AudioEncoderWrapper.isAACSupported(settings)) {
      return { codec: 'aac', codecString: 'mp4a.40.2' };
    }
    if (await AudioEncoderWrapper.isOpusSupported(settings)) {
      return { codec: 'opus', codecString: 'opus' };
    }
    return null;
  }

  /**
   * Get the active codec being used
   */
  getActiveCodec(): { codec: AudioCodec; codecString: string } {
    return { codec: this.activeCodec, codecString: this.activeCodecString };
  }

  /**
   * Initialize the encoder
   */
  async init(): Promise<boolean> {
    if (!('AudioEncoder' in window)) {
      log.error('WebCodecs AudioEncoder not available');
      return false;
    }

    // Determine which codec to use
    let codecToUse: { codec: AudioCodec; codecString: string } | null = null;

    if (this.settings.codec === 'aac') {
      if (await AudioEncoderWrapper.isAACSupported(this.settings)) {
        codecToUse = { codec: 'aac', codecString: 'mp4a.40.2' };
      }
    } else if (this.settings.codec === 'opus') {
      if (await AudioEncoderWrapper.isOpusSupported(this.settings)) {
        codecToUse = { codec: 'opus', codecString: 'opus' };
      }
    } else {
      // Auto-detect: prefer AAC, fall back to Opus
      codecToUse = await AudioEncoderWrapper.detectSupportedCodec(this.settings);
    }

    if (!codecToUse) {
      log.error('No supported audio codec found (tried AAC and Opus)');
      return false;
    }

    this.activeCodec = codecToUse.codec;
    this.activeCodecString = codecToUse.codecString;

    let config: AudioEncoderConfig | null = null;
    try {
      for (const bitrate of getWebCodecsAudioBitrateCandidates(this.activeCodec, this.settings.bitrate)) {
        const candidate: AudioEncoderConfig = {
          codec: this.activeCodecString,
          sampleRate: this.settings.sampleRate,
          numberOfChannels: this.settings.numberOfChannels,
          bitrate,
        };
        const support = await AudioEncoder.isConfigSupported(candidate);
        if (support.supported) {
          config = candidate;
          break;
        }
      }
    } catch (e) {
      log.error('Config support check failed:', e);
      return false;
    }

    if (!config) {
      log.error(`${this.activeCodec.toUpperCase()} configuration not supported`);
      return false;
    }

    const bitrate = config.bitrate ?? DEFAULT_AUDIO_BITRATE;
    this.settings.bitrate = bitrate;
    this.settings.codec = this.activeCodec;

    this.encoder = new AudioEncoder({
      output: (chunk, meta) => this.handleChunk(chunk, meta),
      error: (e) => this.handleError(e),
    });

    try {
      this.encoder.configure(config);
      this.isCancelled = false;
      log.info(`Initialized with ${this.activeCodec.toUpperCase()}: ${this.settings.sampleRate}Hz, ${this.settings.numberOfChannels}ch, ${bitrate / 1000}kbps`);
      return true;
    } catch (e) {
      log.error('Configure failed:', e);
      return false;
    }
  }

  /**
   * Handle encoded chunk output
   */
  private handleChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata): void {
    this.chunks.push(chunk);
    if (meta) {
      this.metadata.push(meta);
    }
  }

  /**
   * Handle encoder errors
   */
  private handleError(error: DOMException): void {
    log.error('Encode error:', error);
  }

  /**
   * Encode an AudioBuffer to AAC chunks
   * @param buffer - Mixed AudioBuffer to encode
   * @param onProgress - Optional progress callback
   */
  async encode(
    buffer: AudioBuffer,
    onProgress?: AudioEncoderProgressCallback,
    shouldCancel?: AudioEncoderCancelPredicate
  ): Promise<void> {
    if (!this.encoder || this.isClosed) {
      throw new Error('[AudioEncoder] Encoder not initialized or already closed');
    }

    this.onProgress = onProgress || null;
    this.totalSamples = buffer.length;
    this.encodedSamples = 0;
    this.chunks = [];
    this.metadata = [];

    // AAC frame size is typically 1024 samples
    const frameSize = 1024;
    const totalFrames = Math.ceil(buffer.length / frameSize);

    log.info(`Encoding ${buffer.duration.toFixed(2)}s audio (${totalFrames} frames)`);

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (this.isCancelled || shouldCancel?.()) {
        this.cancel();
        log.info('Encoding cancelled');
        return;
      }

      const startSample = frameIndex * frameSize;
      const endSample = Math.min(startSample + frameSize, buffer.length);
      const numSamples = endSample - startSample;

      // Extract interleaved samples for this frame
      const frameData = this.extractFrameData(buffer, startSample, numSamples);

      // Create AudioData
      const timestamp = Math.round((startSample / buffer.sampleRate) * 1_000_000); // microseconds

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: buffer.sampleRate,
        numberOfFrames: numSamples,
        numberOfChannels: buffer.numberOfChannels,
        timestamp,
        data: frameData.buffer as ArrayBuffer,
      });

      // Encode
      this.encoder.encode(audioData);
      audioData.close();

      // Update progress
      this.encodedSamples = endSample;
      if (this.onProgress) {
        this.onProgress({
          encodedSamples: this.encodedSamples,
          totalSamples: this.totalSamples,
          percent: Math.round((this.encodedSamples / this.totalSamples) * 100),
        });
      }

      // Yield to allow UI updates every 100 frames
      if (frameIndex % 100 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (this.isCancelled || shouldCancel?.()) {
          this.cancel();
          log.info('Encoding cancelled');
          return;
        }
      }
    }

    log.info(`Encoding complete, ${this.chunks.length} chunks`);
  }

  /**
   * Extract frame data from AudioBuffer as Float32Array
   * Format: planar (all samples of channel 0, then all samples of channel 1, etc.)
   */
  private extractFrameData(
    buffer: AudioBuffer,
    startSample: number,
    numSamples: number
  ): Float32Array {
    const channels = buffer.numberOfChannels;
    const frameData = new Float32Array(numSamples * channels);

    for (let ch = 0; ch < channels; ch++) {
      const channelData = buffer.getChannelData(ch);
      const offset = ch * numSamples;

      for (let i = 0; i < numSamples; i++) {
        const sampleIndex = startSample + i;
        frameData[offset + i] = sampleIndex < channelData.length
          ? channelData[sampleIndex]
          : 0; // Pad with silence if needed
      }
    }

    return frameData;
  }

  /**
   * Flush remaining data and finalize
   */
  async finalize(): Promise<EncodedAudioResult> {
    if (!this.encoder) {
      throw new Error('[AudioEncoder] Encoder not initialized');
    }

    if (!this.isClosed) {
      await this.encoder.flush();
      this.encoder.close();
      this.isClosed = true;
    }

    const duration = this.totalSamples / this.settings.sampleRate;

    log.info(`Finalized: ${this.chunks.length} chunks, ${duration.toFixed(2)}s (${this.activeCodec.toUpperCase()})`);

    return {
      chunks: this.chunks,
      metadata: this.metadata,
      duration,
      settings: this.settings,
      codec: this.activeCodec,
      codecString: this.activeCodecString,
    };
  }

  cancel(): void {
    this.isCancelled = true;
    if (this.encoder && !this.isClosed) {
      try {
        this.encoder.close();
      } catch {
        // Ignore encoder close failures during cancellation.
      }
      this.isClosed = true;
    }
  }

  /**
   * Get encoded chunks (for muxing)
   */
  getChunks(): EncodedAudioChunk[] {
    return this.chunks;
  }

  /**
   * Get metadata for chunks
   */
  getMetadata(): EncodedAudioChunkMetadata[] {
    return this.metadata;
  }

  /**
   * Reset encoder for reuse
   */
  async reset(): Promise<boolean> {
    if (this.encoder && !this.isClosed) {
      this.encoder.close();
    }

    this.encoder = null;
    this.chunks = [];
    this.metadata = [];
    this.encodedSamples = 0;
    this.totalSamples = 0;
    this.isClosed = false;
    this.isCancelled = false;

    return this.init();
  }

  /**
   * Check if encoder is ready
   */
  isReady(): boolean {
    return this.encoder !== null && !this.isClosed;
  }

  /**
   * Get current settings
   */
  getSettings(): AudioEncoderSettings {
    return { ...this.settings };
  }
}

/**
 * Helper to get recommended audio bitrate
 */
export function getRecommendedAudioBitrate(quality: 'low' | 'medium' | 'high' | 'lossless'): number {
  switch (quality) {
    case 'low': return 96_000;
    case 'medium': return 128_000;
    case 'high': return DEFAULT_AUDIO_BITRATE;
    case 'lossless': return DEFAULT_AUDIO_BITRATE;
    default: return DEFAULT_AUDIO_BITRATE;
  }
}

/**
 * Audio codec info for UI
 */
export const AUDIO_CODEC_INFO = {
  aac: {
    name: 'AAC-LC',
    codec: 'mp4a.40.2',
    container: 'mp4',
    description: t('Advanced Audio Coding - universal compatibility'),
    bitrateRange: { min: 96_000, max: DEFAULT_AUDIO_BITRATE },
    sampleRates: [44100, 48000],
  },
  opus: {
    name: 'Opus',
    codec: 'opus',
    container: 'webm',
    description: t('Open source codec - great quality at low bitrates'),
    bitrateRange: { min: 32000, max: 192000 },
    sampleRates: [48000],
  },
} as const;
