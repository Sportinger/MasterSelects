/**
 * A video file whose layout is known before its content exists. Every two seconds of the media have a slot of
 * fixed size, so a player can seek anywhere and only the slots it reads have to be made and sent. The unused rest
 * of a slot is empty space that never travels.
 */
export const SEGMENT_SECONDS = 2,
  SLOT_BYTES = 1536 * 1024,
  AUDIO_RATE = 48_000,
  AUDIO_FRAME = 960;
const VIDEO_SCALE = 90_000,
  VIDEO_TRACK = 1,
  AUDIO_TRACK = 2;

export interface StreamInfo {
  duration: number;
  video: {
    codec: string;
    /** avcC for H.264. */ description: Uint8Array | null;
    width: number;
    height: number;
    fps: number;
  } | null;
  audio: { channels: number } | null;
}
export interface EncodedSample {
  data: Uint8Array;
  /** In seconds. */ duration: number;
  key: boolean;
}
export interface Segment {
  video: EncodedSample[];
  audio: EncodedSample[];
}

const u8 = (...values: number[]): Uint8Array => Uint8Array.from(values);
const u16 = (value: number): Uint8Array => u8((value >>> 8) & 255, value & 255);
const u32 = (value: number): Uint8Array =>
  u8((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
const u64 = (value: number): Uint8Array => join([u32(Math.floor(value / 2 ** 32)), u32(value % 2 ** 32)]);
const text = (value: string): Uint8Array => Uint8Array.from(value, char => char.charCodeAt(0));
const zeros = (count: number): Uint8Array => new Uint8Array(count);
export function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
const box = (type: string, ...parts: Uint8Array[]): Uint8Array => {
  const body = join(parts);
  return join([u32(body.length + 8), text(type), body]);
};
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]): Uint8Array =>
  box(type, u32((version << 24) | flags), ...parts);
const MATRIX = join([u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000)]);

export const segmentCount = (info: StreamInfo): number =>
  Math.max(1, Math.ceil(info.duration / SEGMENT_SECONDS - 1e-6));
const segmentLength = (info: StreamInfo, index: number): number =>
  Math.min(SEGMENT_SECONDS, Math.max(0.02, info.duration - index * SEGMENT_SECONDS));

function videoEntry({ codec, description, width, height }: NonNullable<StreamInfo['video']>): Uint8Array {
  const common = join([
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    u16(0xffff),
  ]);
  if (codec.startsWith('avc')) return box('avc1', common, box('avcC', description!));
  const [, profile = '0', level = '31', depth = '8'] = codec.split('.');
  return box(
    'vp09',
    common,
    full('vpcC', 1, 0, u8(Number(profile), Number(level), (Number(depth) << 4) | (1 << 1), 1, 1, 1), u16(0)),
  );
}
function track(info: StreamInfo, kind: 'video' | 'audio'): Uint8Array {
  const { video, audio } = info,
    isVideo = kind === 'video',
    scale = isVideo ? VIDEO_SCALE : AUDIO_RATE;
  const entry = isVideo
    ? videoEntry(video!)
    : box(
        'Opus',
        zeros(6),
        u16(1),
        zeros(8),
        u16(audio!.channels),
        u16(16),
        zeros(4),
        u32(AUDIO_RATE * 65536),
        box('dOps', u8(0, audio!.channels), u16(0), u32(AUDIO_RATE), u16(0), u8(0)),
      );
  const empty = (type: string): Uint8Array => full(type, 0, 0, u32(0));
  return box(
    'trak',
    full(
      'tkhd',
      0,
      3,
      zeros(8),
      u32(isVideo ? VIDEO_TRACK : AUDIO_TRACK),
      zeros(4),
      u32(Math.round(info.duration * 1000)),
      zeros(12),
      u16(isVideo ? 0 : 0x100),
      zeros(2),
      MATRIX,
      u32((video && isVideo ? video.width : 0) * 65536),
      u32((video && isVideo ? video.height : 0) * 65536),
    ),
    box(
      'mdia',
      full('mdhd', 1, 0, zeros(16), u32(scale), u64(Math.round(info.duration * scale)), u16(0x55c4), zeros(2)),
      full('hdlr', 0, 0, zeros(4), text(isVideo ? 'vide' : 'soun'), zeros(13)),
      box(
        'minf',
        isVideo ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box(
          'stbl',
          full('stsd', 0, 0, u32(1), entry),
          empty('stts'),
          empty('stsc'),
          full('stsz', 0, 0, zeros(8)),
          empty('stco'),
        ),
      ),
    ),
  );
}
/** Everything before the first slot. */
export function streamHeader(info: StreamInfo): Uint8Array<ArrayBuffer> {
  const tracks = [...(info.video ? ['video' as const] : []), ...(info.audio ? ['audio' as const] : [])],
    count = segmentCount(info),
    lead = info.video ? VIDEO_TRACK : AUDIO_TRACK,
    scale = info.video ? VIDEO_SCALE : AUDIO_RATE;
  const moov = box(
    'moov',
    full(
      'mvhd',
      0,
      0,
      zeros(8),
      u32(1000),
      u32(Math.round(info.duration * 1000)),
      u32(0x10000),
      u16(0x100),
      zeros(10),
      MATRIX,
      zeros(24),
      u32(3),
    ),
    ...tracks.map(kind => track(info, kind)),
    box(
      'mvex',
      full('mehd', 0, 0, u32(Math.round(info.duration * 1000))),
      ...tracks.map(kind => full('trex', 0, 0, u32(kind === 'video' ? VIDEO_TRACK : AUDIO_TRACK), u32(1), zeros(12))),
    ),
  );
  const index = full(
    'sidx',
    0,
    0,
    u32(lead),
    u32(scale),
    zeros(8),
    zeros(2),
    u16(count),
    ...Array.from({ length: count }, (_, at) =>
      join([u32(SLOT_BYTES), u32(Math.round(segmentLength(info, at) * scale)), u32(0x90000000)]),
    ),
  );
  return join([box('ftyp', text('iso6'), zeros(4), text('iso6mp41dash')), moov, index]);
}
export const streamBytes = (header: Uint8Array, info: StreamInfo): number =>
  header.length + segmentCount(info) * SLOT_BYTES;

function fragment(
  id: number,
  start: number,
  scale: number,
  samples: readonly EncodedSample[],
  offset: number,
): Uint8Array {
  return box(
    'traf',
    full('tfhd', 0, 0x20000, u32(id)),
    full('tfdt', 1, 0, u64(Math.round(start * scale))),
    full(
      'trun',
      0,
      0x701,
      u32(samples.length),
      u32(offset),
      ...samples.map(sample =>
        join([
          u32(Math.round(sample.duration * scale)),
          u32(sample.data.length),
          u32(sample.key ? 0x2000000 : 0x1010000),
        ]),
      ),
    ),
  );
}
/** One filled slot, or null when the content does not fit. */
export function streamSlot(info: StreamInfo, index: number, segment: Segment): Uint8Array<ArrayBuffer> | null {
  const start = index * SEGMENT_SECONDS,
    videoBytes = join(segment.video.map(sample => sample.data)),
    audioBytes = join(segment.audio.map(sample => sample.data));
  const head = (size: number): Uint8Array =>
    box(
      'moof',
      full('mfhd', 0, 0, u32(index + 1)),
      ...(info.video && segment.video.length
        ? [fragment(VIDEO_TRACK, start, VIDEO_SCALE, segment.video, size + 8)]
        : []),
      ...(info.audio && segment.audio.length
        ? [fragment(AUDIO_TRACK, start, AUDIO_RATE, segment.audio, size + 8 + videoBytes.length)]
        : []),
    );
  const moof = head(head(0).length),
    mdat = box('mdat', videoBytes, audioBytes),
    used = moof.length + mdat.length;
  if (used + 8 > SLOT_BYTES) return null;
  const slot = new Uint8Array(SLOT_BYTES);
  slot.set(moof);
  slot.set(mdat, moof.length);
  slot.set(u32(SLOT_BYTES - used), used);
  slot.set(text('free'), used + 4);
  return slot;
}

/** Keyframes carry their decoder settings, so pieces made by different devices play one after the other. */
export function withParameterSets(sample: Uint8Array, avcC: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let at = 5;
  for (const mask of [31, 255]) {
    let count = avcC[at++]! & mask;
    while (count--) {
      const size = (avcC[at]! << 8) | avcC[at + 1]!;
      parts.push(u32(size), avcC.slice(at + 2, at + 2 + size));
      at += 2 + size;
    }
  }
  return join([...parts, sample]);
}

const COUNTS = 4,
  ENTRY = 9;
/** The form in which a segment travels and is kept. */
export function packSegment(segment: Segment): Uint8Array<ArrayBuffer> {
  const all = [...segment.video, ...segment.audio],
    head = new DataView(new ArrayBuffer(COUNTS + all.length * ENTRY));
  head.setUint16(0, segment.video.length);
  head.setUint16(2, segment.audio.length);
  all.forEach((sample, index) => {
    const at = COUNTS + index * ENTRY;
    head.setUint32(at, sample.data.length);
    head.setFloat32(at + 4, sample.duration);
    head.setUint8(at + 8, sample.key ? 1 : 0);
  });
  return join([new Uint8Array(head.buffer), ...all.map(sample => sample.data)]);
}
export function unpackSegment(bytes: Uint8Array): Segment {
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    video = head.getUint16(0),
    count = video + head.getUint16(2);
  let data = COUNTS + count * ENTRY;
  const samples = Array.from({ length: count }, (_, index): EncodedSample => {
    const at = COUNTS + index * ENTRY,
      size = head.getUint32(at);
    if (data + size > bytes.length) throw new Error('Incomplete media piece');
    data += size;
    return {
      data: bytes.subarray(data - size, data),
      duration: head.getFloat32(at + 4),
      key: head.getUint8(at + 8) === 1,
    };
  });
  return { video: samples.slice(0, video), audio: samples.slice(video) };
}
