import { createHevcFrameProvider, type HevcFrameProvider } from '../hevc/HevcFrameProvider';
import { ALL_FORMATS, EncodedPacketSink, Input, UrlSource, VideoSampleSink } from 'mediabunny';
import type { VideoSample } from 'mediabunny';
import { surfaceFrameIndex, type SurfaceFrameStamp } from '../../planarTracking/surfaceFrameReader';
import { Logger } from '../../logger';
import { FileBlobSource } from '../fileBlobSource';

const log = Logger.create('SourceFrames');

export interface SourceFrameAsset { id: string; url: string; file?: File }
/** Borrowed only for the synchronous frame callback. */
export interface SourceFrameSurface extends SurfaceFrameStamp {
  frame: VideoFrame; rotation: number; width: number; height: number;
}

/** Independent background session. Keeps its decoder cursor across nearby forward
 * requests; seeking it never moves the editor's playback decoder. No canvas/pixels. */
export async function openSourceFrameReader(asset: SourceFrameAsset, signal: AbortSignal) {
  const input = new Input({ formats: ALL_FORMATS, source: asset.file?.size
    ? new FileBlobSource(asset.file, { maxCacheSize: 16 * 1024 * 1024 }) : new UrlSource(asset.url) });
  let hevc: HevcFrameProvider | null = null;
  let cursor: AsyncIterableIterator<VideoSample> | undefined;
  let lastTime = -Infinity;
  let closed = false;
  const stop = async () => {
    hevc?.pause();
    const previous = cursor; cursor = undefined; lastTime = -Infinity;
    await previous?.return?.();
  };
  const close = () => {
    if (closed) return;
    closed = true; void hevc?.destroyAsync(); void stop().catch(() => undefined); input.dispose();
    signal.removeEventListener('abort', close);
  };
  signal.addEventListener('abort', close, { once: true });
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track || (track.codec !== 'hevc' && !await track.canDecode())) throw new Error('Source video cannot be decoded.');
    const packets = new EncodedPacketSink(track);
    const stamps: SurfaceFrameStamp[] = [];
    for await (const packet of packets.packets(undefined, undefined, { metadataOnly: true })) {
      signal.throwIfAborted();
      if (Number.isFinite(packet.timestamp) && packet.duration > 0 && packet.timestamp + packet.duration > 0) {
        stamps.push({ time: packet.timestamp, duration: packet.duration });
      }
      if (stamps.length > 300_000) throw new Error('Source has too many frames for indexed temporal access.');
    }
    const frames = stamps.toSorted((a, b) => a.time - b.time).filter((s, i, all) => i === 0 || s.time > all[i - 1].time);
    if (!frames.length) throw new Error('Source has no timestamped video frames.');
    if (track.codec === 'hevc') {
      const file = asset.file ?? new File([await (await fetch(asset.url, { signal })).blob()], `${asset.id}.mp4`);
      hevc = await createHevcFrameProvider({ sourceId: `source-frames:${asset.id}`, file, policy: 'background' });
      if (!hevc || closed) { void hevc?.destroyAsync(); throw new Error('HEVC source decoder is unavailable.'); }
      return {
        frames, rotation: track.rotation, width: track.displayWidth, height: track.displayHeight, close, idle: stop,
        async *read(times: readonly number[]): AsyncGenerator<SourceFrameSurface> {
          for (const time of times) {
            signal.throwIfAborted();
            const stamp = frames[Math.max(0, surfaceFrameIndex(frames, time))];
            await hevc!.seekExact(stamp.time);
            signal.throwIfAborted();
            const frame = hevc!.getCurrentFrame()?.clone();
            if (!frame) throw new Error(`No HEVC source frame at ${stamp.time}.`);
            try { yield { frame, ...stamp, rotation: track.rotation, width: track.displayWidth, height: track.displayHeight }; }
            finally { frame.close(); }
          }
        },
      };
    }
    const sink = new VideoSampleSink(track);
    // The packet index can list frames the decoder never presents: packets past the end of the edit list, or a last
    // frame a decoder drops when it flushes. Once the decoder ends before such a frame, the last frame it did present
    // stands in for everything after it, and the log says so once.
    let decodedEnd = Infinity;
    /** The last frame the decoder presents before `time`, looking back up to two seconds; null when there is none. */
    const lastPresentedBefore = async (time: number): Promise<number | null> => {
      await stop();
      let found: number | null = null;
      for await (const sample of sink.samples(Math.max(0, time - 2))) {
        if (sample.timestamp < time - 0.6e-6) found = sample.timestamp;
        sample.close();
      }
      return found;
    };
    return {
      frames, rotation: track.rotation, width: track.displayWidth, height: track.displayHeight, close, idle: stop,
      async *read(times: readonly number[]): AsyncGenerator<SourceFrameSurface> {
        for (const time of times) {
          signal.throwIfAborted();
          let target = Math.min(frames[Math.max(0, surfaceFrameIndex(frames, time))].time, decodedEnd);
          // A distant seek must not decode everything between the two windows.
          if (!cursor || target <= lastTime + 0.6e-6 || target - lastTime > 1) {
            await stop(); cursor = sink.samples(target - 0.6e-6);
          }
          while (cursor) {
            const next = await cursor.next();
            if (next.done) {
              const presented = decodedEnd === Infinity ? await lastPresentedBefore(target) : null;
              if (presented === null) throw new Error(`No decoded source frame at ${target}.`);
              decodedEnd = presented;
              log.warn(`${asset.id}: the decoder ends at ${presented}s, before the indexed frame at ${target}s; later frames show the last decoded one.`);
              target = presented;
              await stop(); cursor = sink.samples(target - 0.6e-6);
              continue;
            }
            const sample = next.value;
            let frame: VideoFrame | undefined;
            try {
              signal.throwIfAborted();
              lastTime = sample.timestamp;
              if (sample.timestamp < target - 0.6e-6) continue;
              if (Math.abs(sample.timestamp - target) > 1e-6) throw new Error('Decoder skipped the requested source PTS.');
              frame = sample.toVideoFrame();
              yield { frame, time: target, duration: sample.duration,
                rotation: sample.rotation, width: sample.displayWidth, height: sample.displayHeight };
              break;
            } finally { frame?.close(); sample.close(); }
          }
        }
      },
    };
  } catch (error) { close(); throw error; }
}
export type SourceFrameReader = Awaited<ReturnType<typeof openSourceFrameReader>>;
