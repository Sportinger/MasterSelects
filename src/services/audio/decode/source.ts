import { Logger } from '../../logger';
import type { AudioDecodeSource, AudioDecodeSourceInfo } from '../audioDecodeTypes';
import { AUDIO_ONLY_MAX_SOURCE_BYTES, AUDIO_ONLY_MIN_SOURCE_BYTES, readAudioOnlyContainer } from './audioOnlyContainer';

const log = Logger.create('AudioDecodeSource');

function cloneArrayBuffer(buffer: ArrayBuffer): ArrayBuffer {
  return buffer.slice(0);
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function formatSourceInfo(sourceInfo: AudioDecodeSourceInfo): string {
  const parts = [
    `${sourceInfo.kind} source`,
    `${sourceInfo.size} bytes`,
    sourceInfo.name ? `name=${sourceInfo.name}` : undefined,
    sourceInfo.mimeType ? `mime=${sourceInfo.mimeType}` : undefined,
  ].filter(Boolean);

  return parts.join(', ');
}

export function getAudioDecodeSourceInfo(source: AudioDecodeSource): AudioDecodeSourceInfo {
  switch (source.kind) {
    case 'file':
      return {
        kind: 'file',
        size: source.file.size,
        name: source.file.name,
        mimeType: source.file.type || undefined,
      };
    case 'blob':
      return {
        kind: 'blob',
        size: source.blob.size,
        name: source.name,
        mimeType: source.mimeType ?? (source.blob.type || undefined),
      };
    case 'array-buffer':
      return {
        kind: 'array-buffer',
        size: source.arrayBuffer.byteLength,
        name: source.name,
        mimeType: source.mimeType,
      };
    case 'bytes':
      return {
        kind: 'bytes',
        size: source.bytes.byteLength,
        name: source.name,
        mimeType: source.mimeType,
      };
  }
}

/** A large recording is reduced to its audio before it is read; everything else is read whole. */
async function readBlobForDecode(blob: Blob, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (blob.size >= AUDIO_ONLY_MIN_SOURCE_BYTES && blob.size < AUDIO_ONLY_MAX_SOURCE_BYTES) {
    try {
      const audioOnly = await readAudioOnlyContainer(blob, signal);
      if (audioOnly) return audioOnly;
      log.debug('Source has no separable audio track; reading it whole', { bytes: blob.size });
    } catch (error) {
      signal?.throwIfAborted();
      log.info('Could not separate the audio track; reading the whole source', { bytes: blob.size, error });
    }
  }
  return blob.arrayBuffer();
}

export async function readAudioDecodeSourceBytes(source: AudioDecodeSource, signal?: AbortSignal): Promise<ArrayBuffer> {
  switch (source.kind) {
    case 'file':
      return readBlobForDecode(source.file, signal);
    case 'blob':
      return readBlobForDecode(source.blob, signal);
    case 'array-buffer':
      return cloneArrayBuffer(source.arrayBuffer);
    case 'bytes':
      return bytesToArrayBuffer(source.bytes);
  }
}

export function createSourceFingerprint(sourceInfo: AudioDecodeSourceInfo): string {
  const name = sourceInfo.name ? `:${sourceInfo.name}` : '';
  const mimeType = sourceInfo.mimeType ? `:${sourceInfo.mimeType}` : '';
  return `${sourceInfo.kind}:${sourceInfo.size}${name}${mimeType}`;
}
