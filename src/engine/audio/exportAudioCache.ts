// The export renders the whole show's audio before the first video frame: several full-length PCM
// buffers (2.6 GB each for 113 minutes) that can fail in a tab whose memory is already in use, and
// minutes of work that a second export of unchanged audio repeated. The encoded result is small
// (about 160 MB for 113 minutes of Opus), so it is kept in browser storage under a fingerprint of
// everything the audio depends on, and an export of unchanged audio reuses it (2026-11-17).

import { Logger } from '../../services/logger';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import type { EncodedAudioResult } from './AudioEncoder';

const log = Logger.create('ExportAudioCache');
const CACHE_FOLDER = 'export-audio-cache';
const FORMAT = 1;

export interface ExportAudioCacheSettings {
  sampleRate: number;
  bitrate: number;
  normalize: boolean;
}

/**
 * Only what changes the sound goes into the fingerprint. A list of what to skip let reload-dependent
 * fields (loading and analysis status, track height and name, transcripts) change the key, so a reload
 * rendered unchanged audio again (2026-11-18).
 */
const CLIP_SOUND_KEYS = [
  'id', 'trackId', 'startTime', 'duration', 'inPoint', 'outPoint', 'speed', 'reversed', 'preservesPitch',
  'followsLinkedVideoSpeed', 'freeRun', 'timeRemap', 'transitionIn', 'transitionOut', 'effects', 'mediaFileId',
  'isComposition', 'compositionId', 'hasMixdownAudio', 'linkedClipId',
] as const;
const SOURCE_SOUND_KEYS = ['type', 'mediaFileId', 'filePath', 'naturalDuration'] as const;
const TRACK_SOUND_KEYS = ['id', 'type', 'muted', 'solo', 'audioState'] as const;
/** Analysis results describe the sound; they do not change it. */
const AUDIO_STATE_SKIPPED = new Set(['sourceAnalysisRefs', 'processedAnalysisRefs']);
const MAX_NESTING = 4;

type Fields = Record<string, unknown>;

function pick(source: unknown, keys: readonly string[]): Fields {
  const result: Fields = {};
  if (!source || typeof source !== 'object') return result;
  for (const key of keys) {
    const value = (source as Fields)[key];
    if (value !== undefined) result[key] = value;
  }
  return result;
}

function soundValue(value: unknown): unknown {
  if (typeof File !== 'undefined' && value instanceof File) return { file: value.name, size: value.size, modified: value.lastModified };
  if (typeof Blob !== 'undefined' && value instanceof Blob) return { blob: value.size };
  if (typeof AudioBuffer !== 'undefined' && value instanceof AudioBuffer) return { audioBuffer: value.length };
  if (ArrayBuffer.isView(value)) return { typed: (value as ArrayBufferView).byteLength };
  if (typeof value === 'function') return undefined;
  if (typeof HTMLElement !== 'undefined' && value instanceof HTMLElement) return undefined;
  if (value instanceof Map) return [...value.entries()];
  if (value instanceof Set) return [...value.values()];
  return value;
}

const stableReplacer = (_key: string, value: unknown): unknown => soundValue(value);

function compositionTimeline(compositionId: unknown): { tracks: unknown[]; clips: unknown[] } | null {
  if (typeof compositionId !== 'string') return null;
  const composition = useMediaStore.getState().compositions.find(entry => entry.id === compositionId);
  const data = composition?.timelineData;
  return data ? { tracks: data.tracks ?? [], clips: data.clips ?? [] } : null;
}

function soundOfClip(clip: unknown, keyframes: (clipId: string) => unknown, depth: number): Fields {
  const fields = pick(clip, CLIP_SOUND_KEYS);
  const source = (clip as Fields).source;
  if (source) fields.source = pick(source, SOURCE_SOUND_KEYS);
  const file = (clip as Fields).file;
  if (file) fields.file = soundValue(file);
  const audioState = (clip as Fields).audioState;
  if (audioState && typeof audioState === 'object') {
    const sound = Object.entries(audioState).filter(([key, value]) => !AUDIO_STATE_SKIPPED.has(key) && value !== undefined);
    if (sound.length > 0) fields.audioState = Object.fromEntries(sound);
  }
  if (typeof fields.id === 'string') fields.keyframes = keyframes(fields.id);
  if (fields.isComposition && depth < MAX_NESTING) {
    const nested = compositionTimeline(fields.compositionId);
    if (nested) {
      fields.nested = {
        tracks: nested.tracks.map(track => pick(track, TRACK_SOUND_KEYS)),
        clips: nested.clips.map(child => soundOfClip(child, childId => {
          const stored = (child as Fields).keyframes;
          return (child as Fields).id === childId && stored ? stored : [];
        }, depth + 1)),
      };
    }
  }
  return fields;
}

/** Everything the exported audio depends on: audio clips in range, their keyframes, tracks, master bus and settings. */
export async function computeExportAudioFingerprint(
  startTime: number,
  endTime: number,
  settings: ExportAudioCacheSettings,
): Promise<string> {
  const { clips, tracks, clipKeyframes, masterAudioState } = useTimelineStore.getState();
  const audioTrackIds = new Set(tracks.filter(track => track.type === 'audio').map(track => track.id));
  const inRange = clips
    .filter(clip => audioTrackIds.has(clip.trackId) || clip.source?.type === 'audio' || clip.isComposition)
    .filter(clip => clip.startTime < endTime + 30 && clip.startTime + clip.duration > startTime - 30)
    .toSorted((a, b) => a.id.localeCompare(b.id));
  const payload = JSON.stringify({
    format: FORMAT,
    range: [startTime, endTime],
    settings,
    tracks: tracks.filter(track => audioTrackIds.has(track.id)).map(track => pick(track, TRACK_SOUND_KEYS)),
    masterAudioState,
    clips: inRange.map(clip => soundOfClip(clip, clipId => clipKeyframes.get(clipId) ?? [], 0)),
  }, stableReplacer);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

interface StoredChunk { type: EncodedAudioChunkType; timestamp: number; duration: number | null; byteLength: number }
interface StoredHeader {
  format: number;
  duration: number;
  settings: EncodedAudioResult['settings'];
  codec: EncodedAudioResult['codec'];
  codecString: string;
  metadata: Array<{ decoderConfig?: { codec: string; sampleRate: number; numberOfChannels: number; description?: string } }>;
  chunks: StoredChunk[];
}

const toBase64 = (buffer: ArrayBuffer): string => {
  let text = '';
  for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte);
  return btoa(text);
};
const fromBase64 = (text: string): ArrayBuffer => Uint8Array.from(atob(text), char => char.charCodeAt(0)).buffer;

function descriptionBuffer(description: AllowSharedBufferSource | undefined): ArrayBuffer | undefined {
  if (!description) return undefined;
  if (description instanceof ArrayBuffer) return description;
  const view = description as ArrayBufferView;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer;
}

async function cacheFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(CACHE_FOLDER, { create: true });
  } catch {
    return null;
  }
}

/** The stored audio for this fingerprint, or null. */
export async function loadCachedExportAudio(fingerprint: string): Promise<EncodedAudioResult | null> {
  const folder = await cacheFolder();
  if (!folder) return null;
  try {
    const file = await (await folder.getFileHandle(`${fingerprint}.bin`)).getFile();
    const headerLength = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
    const header = JSON.parse(await file.slice(4, 4 + headerLength).text()) as StoredHeader;
    if (header.format !== FORMAT) return null;
    const data = new Uint8Array(await file.slice(4 + headerLength).arrayBuffer());
    let offset = 0;
    const chunks = header.chunks.map(chunk => {
      const bytes = data.subarray(offset, offset + chunk.byteLength);
      offset += chunk.byteLength;
      return new EncodedAudioChunk({
        type: chunk.type,
        timestamp: chunk.timestamp,
        ...(chunk.duration !== null ? { duration: chunk.duration } : {}),
        data: bytes,
      });
    });
    const metadata = header.metadata.map(entry => entry.decoderConfig ? {
      decoderConfig: {
        ...entry.decoderConfig,
        description: entry.decoderConfig.description ? fromBase64(entry.decoderConfig.description) : undefined,
      },
    } : {});
    log.info(`Reusing rendered export audio (${chunks.length} chunks, ${header.duration.toFixed(1)} s)`);
    return { chunks, metadata, duration: header.duration, settings: header.settings, codec: header.codec, codecString: header.codecString };
  } catch {
    return null;
  }
}

/** Keeps this export's audio for the next export of unchanged audio; earlier entries are removed. */
export async function storeExportAudio(fingerprint: string, result: EncodedAudioResult): Promise<void> {
  const folder = await cacheFolder();
  if (!folder) return;
  try {
    const header: StoredHeader = {
      format: FORMAT,
      duration: result.duration,
      settings: result.settings,
      codec: result.codec,
      codecString: result.codecString,
      metadata: result.metadata.map(entry => {
        const config = entry?.decoderConfig;
        if (!config) return {};
        const description = descriptionBuffer(config.description);
        return { decoderConfig: { codec: config.codec, sampleRate: config.sampleRate, numberOfChannels: config.numberOfChannels, ...(description ? { description: toBase64(description) } : {}) } };
      }),
      chunks: result.chunks.map(chunk => ({ type: chunk.type, timestamp: chunk.timestamp, duration: chunk.duration ?? null, byteLength: chunk.byteLength })),
    };
    const headerBytes = new TextEncoder().encode(JSON.stringify(header));
    const name = `${fingerprint}.bin`;
    for await (const entry of (folder as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) {
      if (entry !== name) await folder.removeEntry(entry).catch(() => undefined);
    }
    const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, headerBytes.byteLength);
    await writable.write(length);
    await writable.write(headerBytes);
    for (const chunk of result.chunks) {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      await writable.write(bytes);
    }
    await writable.close();
    log.info(`Stored rendered export audio for reuse (${result.chunks.length} chunks)`);
  } catch (error) {
    log.warn('Could not keep the rendered export audio for reuse', error);
  }
}
