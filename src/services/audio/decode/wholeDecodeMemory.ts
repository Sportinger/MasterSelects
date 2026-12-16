// Long audio that can neither be streamed nor read in parts is decoded into one AudioBuffer. That can
// need several GB and end the tab, so it is logged and shown instead of happening silently.

import { Logger } from '../../logger';
import { AUDIO_ONLY_MAX_SOURCE_BYTES } from './audioOnlyContainer';
import { readMp4Movie } from './mp4AudioTables';

const log = Logger.create('WholeAudioDecode');

const GIGABYTE = 1024 ** 3;
/** Smaller files hold less audio than the limits below, even as low-bitrate speech. */
const MIN_CHECKED_BYTES = 8 * 1024 * 1024;
/** Measured while importing an hour of stereo audio in Chrome: the tab grows by 2.4 times the decoded samples. */
const PEAK_PER_PCM_BYTE = 2.5;
const DECODED_SAMPLE_RATE = 48_000;

export interface WholeDecodeNotice { name: string; durationSeconds: number; memoryBytes: number }

let notice: WholeDecodeNotice | null = null;
const listeners = new Set<() => void>();
const reported = new Set<string>();

function setNotice(next: WholeDecodeNotice | null): void {
  notice = next;
  for (const listener of listeners) listener();
}

export function getWholeDecodeNotice(): WholeDecodeNotice | null { return notice; }
export function dismissWholeDecodeNotice(): void { if (notice) setNotice(null); }
export function subscribeWholeDecodeNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Memory one tab can spare; browsers that do not tell (Safari, Firefox) count as small devices. */
function riskyMemoryBytes(): number {
  const deviceGigabytes = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  return (deviceGigabytes > 4 ? 3 : 1.5) * GIGABYTE;
}

async function readAudioSize(file: File): Promise<{ durationSeconds: number; channels: number } | null> {
  const [{ ALL_FORMATS, Input }, { FileBlobSource }] = await Promise.all([import('mediabunny'), import('../../mediaRuntime/fileBlobSource')]);
  const input = new Input({ formats: ALL_FORMATS, source: new FileBlobSource(file, { maxCacheSize: 8 * 1024 * 1024 }) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    const durationSeconds = await track.computeDuration();
    return { durationSeconds, channels: track.numberOfChannels };
  } finally {
    input.dispose();
  }
}

/** Called when a whole decode starts. Reads the container, never decodes and never fails. */
export async function reportWholeDecodeMemory(file: File): Promise<void> {
  const key = `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
  if (file.size < MIN_CHECKED_BYTES || reported.has(key)) return;
  reported.add(key);
  try {
    const audio = await readAudioSize(file);
    if (!audio) return;
    const { durationSeconds, channels } = audio;
    const readWhole = file.size < AUDIO_ONLY_MAX_SOURCE_BYTES && !await readMp4Movie(file);
    const memoryBytes = durationSeconds * DECODED_SAMPLE_RATE * channels * 4 * PEAK_PER_PCM_BYTE + (readWhole ? file.size : 0);
    if (!(memoryBytes >= riskyMemoryBytes())) return;
    log.warn('Long audio is decoded in one piece and needs much memory', {
      file: file.name, durationSeconds: Math.round(durationSeconds), channels, estimatedMegabytes: Math.round(memoryBytes / 1024 ** 2),
    });
    setNotice({ name: file.name, durationSeconds, memoryBytes });
  } catch (error) {
    log.debug('Could not estimate the memory of a whole audio decode', { file: file.name, error });
  }
}
