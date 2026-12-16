import { ALL_FORMATS, AudioBufferSink, Input, type InputAudioTrack } from 'mediabunny';
import {
  AUDIO_FRAME,
  AUDIO_RATE,
  SEGMENT_SECONDS,
  SLOT_BYTES,
  packSegment,
  segmentCount,
  withParameterSets,
  type EncodedSample,
  type Segment,
  type StreamInfo,
} from '../../../collab/media/streamFile';
import { AUDIO_BITS, VIDEO_BITS } from './joinLoad';
import { openSourceFrameReader } from '../../mediaRuntime/sourceFrames/SourceFrameReader';
import { FileBlobSource } from '../../mediaRuntime/fileBlobSource';

const MAX_WIDTH = 1280,
  MAX_FPS = 30;
/** Opus needs a moment to settle, and delays the sound by this many samples. */
const AUDIO_LEAD = 4 * AUDIO_FRAME,
  OPUS_DELAY = 312;
type FrameReader = Awaited<ReturnType<typeof openSourceFrameReader>>;

/** Makes small preview pieces of one original, only for the moments somebody looks at. */
export class StreamMaker {
  readonly info: StreamInfo;
  private readonly frames: FrameReader | null;
  private readonly sound: InputAudioTrack | null;
  private readonly input: Input;
  private readonly stop: AbortController;
  private queue: Promise<unknown> = Promise.resolve();
  private constructor(
    info: StreamInfo,
    frames: FrameReader | null,
    sound: InputAudioTrack | null,
    input: Input,
    stop: AbortController,
  ) {
    this.info = info;
    this.frames = frames;
    this.sound = sound;
    this.input = input;
    this.stop = stop;
  }

  static async open(id: string, file: File): Promise<StreamMaker> {
    const input = new Input({ formats: ALL_FORMATS, source: new FileBlobSource(file) }),
      stop = new AbortController();
    try {
      const [track, audio] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()];
      const sound = audio && (await audio.canDecode()) ? audio : null,
        duration = await input.computeDuration();
      const frames = track ? await openSourceFrameReader({ id, url: '', file }, stop.signal) : null;
      if (!frames && !sound) throw new Error('Neither picture nor sound can be decoded here');
      let video: StreamInfo['video'] = null;
      if (frames) {
        const scale = Math.min(1, MAX_WIDTH / Math.max(frames.width, frames.height)),
          even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
        const rate = frames.frames.length / Math.max(0.04, duration),
          width = even(frames.width),
          height = even(frames.height);
        const codec = (
          await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width, height, avc: { format: 'avc' } }).catch(
            () => null,
          )
        )?.supported
          ? 'avc1.42001f'
          : 'vp09.00.31.08';
        video = {
          codec,
          description: null,
          width,
          height,
          fps: Math.min(MAX_FPS, [23.976, 24, 25, 29.97, 30].find(value => Math.abs(value - rate) < 0.012) ?? rate),
        };
      }
      const maker = new StreamMaker(
        { duration, video, audio: sound ? { channels: Math.min(2, sound.numberOfChannels) } : null },
        frames,
        sound,
        input,
        stop,
      );
      if (video?.codec.startsWith('avc')) await maker.video(0, VIDEO_BITS, 1);
      return maker;
    } catch (error) {
      stop.abort();
      input.dispose();
      throw error;
    }
  }
  close(): void {
    this.stop.abort();
    this.input.dispose();
  }
  /** One after the other: pieces next to each other share the decoder's position. */
  make(index: number): Promise<Uint8Array<ArrayBuffer>> {
    const made = this.queue.then(async () => {
      if (index < 0 || index >= segmentCount(this.info)) throw new Error('There is no such piece');
      const audio = await this.audio(index);
      for (let bits = VIDEO_BITS; ; bits /= 2) {
        const segment: Segment = { video: await this.video(index, bits), audio },
          bytes = packSegment(segment);
        if (bytes.length < SLOT_BYTES - 16 * 1024 || bits < 100_000) return bytes;
      }
    });
    this.queue = made.catch(() => {});
    return made;
  }
  private async video(index: number, bitrate: number, limit = Infinity): Promise<EncodedSample[]> {
    const { video } = this.info;
    if (!video || !this.frames) return [];
    const { width, height, fps } = video,
      start = index * SEGMENT_SECONDS,
      end = Math.min(start + SEGMENT_SECONDS, this.info.duration),
      samples: EncodedSample[] = [];
    // Frames keep their place on one grid over the whole file, also where a rate such as 23.976 crosses a piece.
    const first = Math.ceil(start * fps - 1e-6),
      count = Math.min(limit, Math.max(1, Math.ceil(end * fps - 1e-6) - first)),
      times = Array.from({ length: count }, (_, at) => (first + at) / fps);
    let failure: unknown = null;
    const encoder = new VideoEncoder({
      error: error => {
        failure = error;
      },
      output: (chunk, meta) => {
        const description = meta?.decoderConfig?.description;
        if (description && video.codec.startsWith('avc'))
          video.description = new Uint8Array(
            description instanceof ArrayBuffer
              ? description.slice(0)
              : new Uint8Array(
                  (description as ArrayBufferView).buffer,
                  (description as ArrayBufferView).byteOffset,
                  (description as ArrayBufferView).byteLength,
                ).slice(),
          );
        const data = new Uint8Array(chunk.byteLength),
          at = samples.length;
        chunk.copyTo(data);
        const from = at === 0 ? start : times[at]!,
          to = at + 1 < times.length ? times[at + 1]! : end;
        samples.push({
          data: chunk.type === 'key' && video.description ? withParameterSets(data, video.description) : data,
          duration: Math.max(0.001, to - from),
          key: chunk.type === 'key',
        });
      },
    });
    encoder.configure({
      codec: video.codec,
      width,
      height,
      bitrate,
      framerate: fps,
      latencyMode: 'realtime',
      ...(video.codec.startsWith('avc') ? { avc: { format: 'avc' as const } } : {}),
    });
    const canvas = new OffscreenCanvas(width, height),
      context = canvas.getContext('2d', { alpha: false })!;
    try {
      let at = 0;
      for await (const { frame, rotation } of this.frames.read(times.map(time => time + 0.5 / Math.max(fps, 60)))) {
        if (failure) throw failure;
        const turned = rotation % 180 !== 0;
        context.setTransform(1, 0, 0, 1, width / 2, height / 2);
        context.rotate((rotation * Math.PI) / 180);
        context.drawImage(
          frame,
          turned ? -height / 2 : -width / 2,
          turned ? -width / 2 : -height / 2,
          turned ? height : width,
          turned ? width : height,
        );
        const picture = new VideoFrame(canvas, { timestamp: Math.round(times[at]! * 1e6) });
        encoder.encode(picture, { keyFrame: at === 0 });
        picture.close();
        at++;
        if (encoder.encodeQueueSize > 8) await new Promise(resolve => setTimeout(resolve, 2));
      }
      await encoder.flush();
      if (failure) throw failure;
      return samples;
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
  }
  private async audio(index: number): Promise<EncodedSample[]> {
    const { audio, duration } = this.info;
    if (!audio || !this.sound) return [];
    const start = index * SEGMENT_SECONDS,
      packets = Math.ceil((Math.min(SEGMENT_SECONDS, duration - start) * AUDIO_RATE) / AUDIO_FRAME - 1e-6),
      length = AUDIO_LEAD + packets * AUDIO_FRAME,
      from = start + (OPUS_DELAY - AUDIO_LEAD) / AUDIO_RATE;
    const mix = new OfflineAudioContext(audio.channels, length, AUDIO_RATE);
    for await (const { buffer, timestamp } of new AudioBufferSink(this.sound).buffers(
      Math.max(0, from - 0.05),
      from + length / AUDIO_RATE,
    )) {
      const node = mix.createBufferSource(),
        at = timestamp - from;
      node.buffer = buffer;
      node.connect(mix.destination);
      if (at >= 0) node.start(at);
      else if (-at < buffer.duration) node.start(0, -at);
    }
    const rendered = await mix.startRendering(),
      samples: EncodedSample[] = [],
      pcm = new Float32Array(length * audio.channels);
    for (let channel = 0; channel < audio.channels; channel++)
      pcm.set(rendered.getChannelData(channel), channel * length);
    let failure: unknown = null;
    const encoder = new AudioEncoder({
      error: error => {
        failure = error;
      },
      output: chunk => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        samples.push({ data, duration: AUDIO_FRAME / AUDIO_RATE, key: true });
      },
    });
    encoder.configure({ codec: 'opus', sampleRate: AUDIO_RATE, numberOfChannels: audio.channels, bitrate: AUDIO_BITS });
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: AUDIO_RATE,
      numberOfChannels: audio.channels,
      numberOfFrames: length,
      timestamp: 0,
      data: pcm,
    });
    encoder.encode(data);
    data.close();
    await encoder.flush();
    encoder.close();
    if (failure) throw failure;
    return samples.slice(AUDIO_LEAD / AUDIO_FRAME, AUDIO_LEAD / AUDIO_FRAME + packets);
  }
}
