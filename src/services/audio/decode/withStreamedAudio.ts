import { Logger } from '../../logger';
import { isCancellationError } from './errors';
import { openStreamedAudio, type StreamedAudio } from './streamedAudio';

const log = Logger.create('StreamedAudio');

/**
 * Runs `work` with the audio of a long recording decoded while it is read. Null when the recording
 * does not qualify or streaming failed on the way; the caller then decodes it whole.
 */
export async function withStreamedAudio<T>(
  file: File,
  work: (audio: StreamedAudio) => Promise<T>,
  options: { context?: AudioContext; signal?: AbortSignal } = {},
): Promise<T | null> {
  if (typeof AudioDecoder === 'undefined' || (!options.context && typeof AudioContext === 'undefined')) return null;
  let context = options.context;
  let audio: StreamedAudio | null = null;
  try {
    context ??= new AudioContext();
    audio = await openStreamedAudio(file, { context, signal: options.signal });
    if (!audio) return null;
    const result = await work(audio);
    // The waveform keeps its preview when the pyramid fails; a decode failure still needs the whole decode.
    if (audio.failure) throw audio.failure;
    return result;
  } catch (error) {
    options.signal?.throwIfAborted();
    if (isCancellationError(error)) throw error;
    log.info('Could not decode the recording while reading it; decoding it whole', { file: file.name, error });
    return null;
  } finally {
    audio?.dispose();
    if (context && context !== options.context) void context.close().catch(() => undefined);
  }
}
