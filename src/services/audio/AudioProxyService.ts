import type { MediaFile, ProxyStatus } from '../../stores/mediaStore/types';
import { encodeAudioBufferToWavBlob, encodeAudioSectionsToWavBlob } from '../../engine/audio/AudioFileEncoder';
import { projectFileService } from '../project/ProjectFileService';
import { Logger } from '../logger';
import { getSharedAudioDecodeService } from './AudioDecodeService';
import { BROWSER_AUDIO_DECODE_DECODER_ID } from './decode/browserFallbackRuntime';
import { decideTurboResCodec } from '../mediaRuntime/prores/turboResCodecIdentity';
import { isHapCodecId } from '../hap/hapCodecIdentity';
import { isDxvFourCC } from '../dxv/core/formats';
import { MediaAudioRangeReader } from '../../engine/audio/exportPipeline/MediaAudioRangeReader';
import { readIsobmffMetadata } from '../mediaMetadata/isobmffMetadata';
import { isMxfFile } from '../mediaMetadata/mxf/mxfMediaMetadata';
import { MxfAudioUnavailableError } from '../mediaRuntime/mxf/mxfPcmWav';
import { buildMxfAudioProxyWav } from '../mediaRuntime/mxf/mxfAudioProxyClient';
import { readLongPcmWavInfo } from './longPcmWav';
import { isUndecodableAudioSourceError } from './decode/errors';
import { decodeSourceAudioShared } from './decode/sharedSourceAudioDecode';
import { withStreamedAudio } from './decode/withStreamedAudio';
import { isSourceAudioMissingError } from './decode/sourceAudioDecodeFailures';

const log = Logger.create('AudioProxy');

export interface AudioProxyGenerationUpdate {
  status: ProxyStatus;
  progress: number;
  storageKey: string;
  url?: string;
  error?: string;
}

export interface AudioProxyGenerationCallbacks {
  onUpdate?: (update: AudioProxyGenerationUpdate) => void;
  force?: boolean;
}

const activeJobs = new Map<string, Promise<void>>();

export function getAudioProxyStorageKey(mediaFile: Pick<MediaFile, 'id' | 'fileHash' | 'audioProxyStorageKey'>): string {
  return mediaFile.audioProxyStorageKey || mediaFile.fileHash || mediaFile.id;
}

/**
 * The finished WAV audio proxy as a File. Project storage comes first: it is
 * disk-backed (ranged reads stay cheap) and keeps stable name, size and
 * modification time, so analyses saved for it are found again after reload.
 */
export async function readStoredAudioProxyFile(
  mediaFile: Pick<MediaFile, 'id' | 'name' | 'fileHash' | 'audioProxyStorageKey' | 'audioProxyUrl'>,
): Promise<File | null> {
  const storageKey = getAudioProxyStorageKey(mediaFile);
  if (projectFileService.isProjectOpen()) {
    const stored = await projectFileService.getProxyAudio(storageKey).catch(() => null);
    if (stored) return stored;
  }
  if (!mediaFile.audioProxyUrl) return null;
  try {
    const response = await fetch(mediaFile.audioProxyUrl);
    if (!response.ok) return null;
    return new File([await response.blob()], `${storageKey}.audio-proxy.wav`, { type: 'audio/wav', lastModified: 0 });
  } catch (error) {
    log.debug('Audio proxy URL is not readable', { mediaId: mediaFile.id, error });
    return null;
  }
}

export function shouldGenerateAudioProxy(mediaFile: Pick<MediaFile, 'type' | 'hasAudio' | 'audioCodec'>): boolean {
  if (mediaFile.type === 'audio') return true;
  if (mediaFile.type !== 'video') return false;
  return mediaFile.hasAudio !== false || Boolean(mediaFile.audioCodec);
}

async function resolveSourceFile(mediaFile: MediaFile): Promise<File | null> {
  if (mediaFile.file && mediaFile.file.size > 0) {
    return mediaFile.file;
  }

  if (mediaFile.projectPath && projectFileService.isProjectOpen()) {
    const result = await projectFileService.getFileFromRaw(mediaFile.projectPath);
    if (result?.file) return result.file;
  }

  if (mediaFile.url) {
    try {
      const response = await fetch(mediaFile.url);
      if (response.ok) {
        const blob = await response.blob();
        return new File([blob], mediaFile.name, { type: blob.type || mediaFile.file?.type || '' });
      }
    } catch (error) {
      log.warn('Failed to read media URL for audio proxy', { mediaId: mediaFile.id, error });
    }
  }

  return null;
}

/**
 * Builds the WAV for MXF sources outside the project write batch.
 * Returns the WAV, null for non-MXF sources, or 'handled' when a final status was reported.
 */
async function prebuildMxfAudioProxy(
  mediaFile: MediaFile,
  storageKey: string,
  callbacks: AudioProxyGenerationCallbacks,
): Promise<Blob | null | 'handled'> {
  if (projectFileService.isProjectOpen() && !callbacks.force
    && await projectFileService.hasProxyAudio(storageKey)) {
    return null; // the generation path reports 'ready'
  }
  const sourceFile = await resolveSourceFile(mediaFile);
  if (!sourceFile || !await isMxfFile(sourceFile)) return null;
  callbacks.onUpdate?.({ status: 'generating', progress: 2, storageKey });
  try {
    // Neither Mediabunny nor decodeAudioData read MXF: a worker streams the PCM elements to WAV.
    return await buildMxfAudioProxyWav(sourceFile, {
      onProgress: (fraction) => callbacks.onUpdate?.({
        status: 'generating',
        progress: Math.round(2 + fraction * 86),
        storageKey,
      }),
    });
  } catch (error) {
    if (error instanceof MxfAudioUnavailableError) {
      callbacks.onUpdate?.({ status: 'none', progress: 0, storageKey });
      return 'handled';
    }
    const message = error instanceof Error ? error.message : String(error);
    callbacks.onUpdate?.({ status: 'error', progress: 0, storageKey, error: message });
    log.warn('MXF audio proxy failed', { mediaId: mediaFile.id, name: mediaFile.name, error });
    return 'handled';
  }
}

export async function ensureAudioProxyForMediaFile(
  mediaFile: MediaFile,
  callbacks: AudioProxyGenerationCallbacks = {},
): Promise<void> {
  if (!shouldGenerateAudioProxy(mediaFile)) {
    return;
  }

  const storageKey = getAudioProxyStorageKey(mediaFile);
  // Relinking keeps the media ID while a job for its old source may still run.
  const jobKey = JSON.stringify([mediaFile.id, storageKey]);
  const existingJob = activeJobs.get(jobKey);
  if (existingJob) {
    await existingJob;
    return;
  }

  let readyUpdate: AudioProxyGenerationUpdate | undefined;
  const job = (async () => {
    // Source extraction and encoding run before the finished proxy is stored.
    // Neither may hold the project's artifact write batch and block a save.
    const prebuilt = await prebuildMxfAudioProxy(mediaFile, storageKey, callbacks);
    if (prebuilt === 'handled') return;
    await generateAudioProxy(prebuilt);
  })();

  async function generateAudioProxy(prebuiltWav: Blob | null): Promise<void> {
    callbacks.onUpdate?.({ status: 'generating', progress: 2, storageKey });

    if (projectFileService.isProjectOpen() && !callbacks.force) {
      const existing = await projectFileService.hasProxyAudio(storageKey);
      if (existing) {
        readyUpdate = { status: 'ready', progress: 100, storageKey };
        return;
      }
    }

    const sourceFile = await resolveSourceFile(mediaFile);
    if (!sourceFile) {
      callbacks.onUpdate?.({
        status: 'error',
        progress: 0,
        storageKey,
        error: 'Audio source is not available',
      });
      return;
    }

    callbacks.onUpdate?.({ status: 'generating', progress: 18, storageKey });

    let wavBlob: Blob | null = prebuiltWav;

    // Long PCM WAV plays directly from the source; a proxy would need a whole-file decode.
    if (!wavBlob && await readLongPcmWavInfo(sourceFile)) {
      callbacks.onUpdate?.({ status: 'none', progress: 0, storageKey });
      return;
    }

    const usesProviderAudio = decideTurboResCodec(mediaFile.videoCodecId, true).kind === 'turbores' || isHapCodecId(mediaFile.videoCodecId) || isDxvFourCC(mediaFile.videoCodecId);
    if (!wavBlob && !usesProviderAudio) {
      // Long recordings: one minute of PCM in memory at a time instead of all of it.
      wavBlob = await withStreamedAudio(sourceFile, audio => encodeAudioSectionsToWavBlob(audio, fraction => {
        callbacks.onUpdate?.({ status: 'generating', progress: 18 + Math.round(fraction * 72), storageKey });
      }));
    }

    if (!wavBlob) {
      let audioBuffer: AudioBuffer;
      try {
        callbacks.onUpdate?.({ status: 'generating', progress: 35, storageKey });
        if (usesProviderAudio) {
          const duration = mediaFile.duration ?? (await readIsobmffMetadata(sourceFile))?.duration;
          if (!duration || duration <= 0) {
            throw new Error('Provider-codec audio proxy could not determine source duration');
          }
          const reader = new MediaAudioRangeReader(sourceFile);
          try {
            audioBuffer = await reader.read(0, duration);
          } finally {
            reader.dispose();
          }
        } else {
          // Browser decodeAudioData, then container/WebCodecs, then FFmpeg WASM: sources the
          // browser cannot decode (WMA, ALAC, AC-3, ...) still get a playable WAV proxy. The chain
          // is shared with the source waveform job of the same file (one decode per source).
          const decoded = await decodeSourceAudioShared(sourceFile, {
            browserAttempt: {
              id: BROWSER_AUDIO_DECODE_DECODER_ID,
              decode: () => getSharedAudioDecodeService().decodeAudioBuffer(
                { kind: 'file', file: sourceFile },
                {
                  mediaFileId: mediaFile.id,
                  sourceFingerprint: storageKey,
                  metadata: {
                    source: 'audio-proxy',
                    sourceFileName: sourceFile.name,
                    sourceFileSize: sourceFile.size,
                  },
                },
              ),
            },
            retryRememberedFailure: callbacks.force,
          });
          audioBuffer = decoded.buffer;
          if (decoded.decoderId !== BROWSER_AUDIO_DECODE_DECODER_ID) {
            log.info('Audio proxy decoded with a fallback decoder', {
              mediaId: mediaFile.id, name: mediaFile.name, decoderId: decoded.decoderId,
            });
          }
        }
      } catch (error) {
        if (mediaFile.type === 'video' && isSourceAudioMissingError(error)) {
          callbacks.onUpdate?.({ status: 'none', progress: 0, storageKey });
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        callbacks.onUpdate?.({ status: 'error', progress: 0, storageKey, error: message });
        // An undecodable source shows as the proxy error status; the waveform analysis
        // logs the one explained warning for it.
        if (isUndecodableAudioSourceError(error)) {
          log.debug('Audio proxy decode failed', { mediaId: mediaFile.id, name: mediaFile.name, error });
        } else {
          log.warn('Audio proxy decode failed', { mediaId: mediaFile.id, name: mediaFile.name, error });
        }
        return;
      }

      callbacks.onUpdate?.({ status: 'generating', progress: 75, storageKey });
      try {
        wavBlob = encodeAudioBufferToWavBlob(audioBuffer);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        callbacks.onUpdate?.({ status: 'error', progress: 0, storageKey, error: message });
        log.warn('Audio proxy WAV encode failed', { mediaId: mediaFile.id, name: mediaFile.name, error });
        return;
      }
    }

    callbacks.onUpdate?.({ status: 'generating', progress: 92, storageKey });

    if (projectFileService.isProjectOpen()) {
      const saved = await projectFileService.saveProxyAudio(storageKey, wavBlob);
      if (!saved) {
        callbacks.onUpdate?.({
          status: 'error',
          progress: 0,
          storageKey,
          error: 'Could not save audio proxy to project',
        });
        return;
      }

      readyUpdate = { status: 'ready', progress: 100, storageKey };
      return;
    }

    readyUpdate = {
      status: 'ready',
      progress: 100,
      storageKey,
      url: URL.createObjectURL(wavBlob),
    };
  }

  const settled = job.then(() => {
    // Ready means the WAV sidecar or temporary URL is available. Concurrent or
    // parent batches may still be staging package artifacts for a later save.
    if (readyUpdate) callbacks.onUpdate?.(readyUpdate);
  }, (error: unknown) => {
    // Only generation/batch failures own an unpublished URL. A ready callback
    // may publish it before throwing, so its errors must not revoke that URL.
    if (readyUpdate?.url) URL.revokeObjectURL(readyUpdate.url);
    callbacks.onUpdate?.({
      status: 'error', progress: 0, storageKey,
      error: error instanceof Error ? error.message : 'Could not save audio proxy to project',
    });
    throw error;
  });

  activeJobs.set(jobKey, settled);
  try {
    await settled;
  } finally {
    activeJobs.delete(jobKey);
  }
}
