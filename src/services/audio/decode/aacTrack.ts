// The AAC-LC track of an MP4/MOV/M4A: its packets, its presentation range, and excerpts as files of their own.

import { boxHeader, childBoxes, copyChunks, descend, readChunks, type Box, type Chunk, type Mp4Movie } from './mp4AudioTables';

/** Samples in one AAC-LC packet. */
export const AAC_FRAME = 1024;

export interface AacTrack {
  movie: Mp4Movie;
  /** The whole `stsd` box. */
  description: Uint8Array;
  /** AudioSpecificConfig for a WebCodecs decoder. */
  config: Uint8Array<ArrayBuffer>;
  sampleRate: number;
  channels: number;
  packets: Chunk[];
  /** First and last (exclusive) media sample of the presentation. */
  editStart: number;
  editEnd: number;
  /** Samples of the last packet that count. */
  lastDelta: number;
  hasEdit: boolean;
}

/** The AudioSpecificConfig of an AAC-LC track; null for every other codec, including AAC with SBR. */
function readAacLcConfig(view: DataView, entry: Box): Uint8Array<ArrayBuffer> | null {
  if (entry.type !== 'mp4a') return null;
  // Finds the esds descriptor with the AudioSpecificConfig, also inside a QuickTime `wave` box.
  for (let at = entry.body; at + 12 < entry.end; at += 1) {
    if (view.getUint32(at) !== 0x65736473) continue;
    const esdsEnd = Math.min(entry.end, at - 4 + view.getUint32(at - 4));
    let cursor = at + 8;
    const descriptor = () => {
      const tag = view.getUint8(cursor++);
      let length = 0;
      for (let more = true; more;) { const byte = view.getUint8(cursor++); length = length * 128 + (byte & 127); more = byte >= 128; }
      return { tag, length };
    };
    if (descriptor().tag !== 3) return null;
    const flags = view.getUint8(cursor + 2);
    cursor += 3;
    if (flags !== 0) return null;
    if (descriptor().tag !== 4 || view.getUint8(cursor) !== 0x40) return null;
    cursor += 13;
    const config = descriptor();
    // Two bytes: object type 2, no SBR/PS extension behind it. FFmpeg appends an explicit "no SBR" (56 e5 00).
    if (config.tag !== 5 || config.length < 2 || cursor + config.length > esdsEnd) return null;
    if (view.getUint8(cursor) >> 3 !== 2 || (view.getUint8(cursor + 1) & 4) !== 0) return null;
    if (config.length !== 2 && !(config.length === 5 && view.getUint16(cursor + 2) === 0x56e5 && view.getUint8(cursor + 4) === 0)) return null;
    return new Uint8Array(view.buffer as ArrayBuffer, view.byteOffset + cursor, config.length).slice();
  }
  return null;
}

/** Tables and packets of the only audio track; null when they are not one plain AAC-LC presentation. */
export function readAacTrack(movie: Mp4Movie): AacTrack | null {
  const { view, source, header } = movie;
  if (movie.audioTracks.length !== 1) return null;
  const track = movie.audioTracks[0]!;
  const table = descend(view, track, 'mdia', 'minf', 'stbl');
  const mediaHeader = descend(view, track, 'mdia', 'mdhd');
  if (!table || !mediaHeader) return null;
  const tables = childBoxes(view, table.body, table.end);
  const find = (type: string) => tables.find(box => box.type === type);
  const description = find('stsd'), times = find('stts'), sizes = find('stsz'), layout = find('stsc');
  const chunks = readChunks(view, table);
  if (!description || !times || !sizes || !layout || !chunks || find('ctts')) return null;
  const [entry] = childBoxes(view, description.body + 8, description.end);
  const config = entry && readAacLcConfig(view, entry);
  if (!entry || !config) return null;
  // 1 to 6 channels are numbered as such, 7 means eight.
  const channelCode = (config[1]! >> 3) & 15;
  if (channelCode < 1 || channelCode > 6) return null;
  const sampleRate = view.getUint32(mediaHeader.body + (view.getUint8(mediaHeader.body) === 1 ? 20 : 12));
  // Below this rate AAC may carry SBR without saying so in the header.
  if (sampleRate < 32_000 || view.getUint16(entry.body + 24) !== sampleRate) return null;

  // Every packet holds one frame; only the last one may state a shorter duration.
  const count = view.getUint32(sizes.body + 8);
  const runs = view.getUint32(times.body + 4);
  const run = (index: number) => ({ count: view.getUint32(times.body + 8 + index * 8), delta: view.getUint32(times.body + 12 + index * 8) });
  if (runs < 1 || runs > 2 || run(0).delta !== AAC_FRAME || (runs === 2 && (run(1).count !== 1 || run(1).delta > AAC_FRAME))) return null;
  if (run(0).count + (runs === 2 ? 1 : 0) !== count || view.getUint32(sizes.body + 4) !== 0) return null;
  const lastDelta = runs === 2 ? run(1).delta : AAC_FRAME;

  const packets: Chunk[] = [];
  const layoutRuns = view.getUint32(layout.body + 4);
  let layoutRun = 0;
  chunks.forEach((chunk, index) => {
    while (layoutRun + 1 < layoutRuns && view.getUint32(layout.body + 8 + (layoutRun + 1) * 12) <= index + 1) layoutRun += 1;
    let offset = chunk.offset;
    for (let left = view.getUint32(layout.body + 12 + layoutRun * 12); left > 0 && packets.length < count; left -= 1) {
      const size = view.getUint32(sizes.body + 12 + packets.length * 4);
      packets.push({ offset, size });
      offset += size;
    }
  });
  if (packets.length !== count) return null;

  const mediaEnd = (count - 1) * AAC_FRAME + lastDelta;
  const list = descend(view, track, 'edts', 'elst');
  let editStart = 0, editEnd = mediaEnd;
  if (list) {
    const wide = view.getUint8(list.body) === 1;
    if (view.getUint32(list.body + 4) !== 1) return null;
    const duration = wide ? Number(view.getBigUint64(list.body + 8)) : view.getUint32(list.body + 8);
    editStart = wide ? Number(view.getBigInt64(list.body + 16)) : view.getInt32(list.body + 12);
    if (editStart < 0 || view.getUint32(list.body + (wide ? 24 : 16)) !== 0x10000) return null;
    const movieScale = view.getUint32(header.body + (view.getUint8(header.body) === 1 ? 20 : 12));
    // A duration of 0 means "to the end".
    if (duration > 0) editEnd = Math.min(mediaEnd, editStart + Math.round(duration * sampleRate / movieScale));
  }
  if (editEnd <= editStart) return null;
  return {
    movie, config, sampleRate, packets, editStart, editEnd, lastDelta,
    channels: channelCode, hasEdit: list !== undefined,
    description: source.subarray(description.start, description.end),
  };
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const size = 8 + parts.reduce((sum, part) => sum + part.byteLength, 0);
  const result = new Uint8Array(size);
  result.set(boxHeader(type, size));
  let at = 8;
  for (const part of parts) { result.set(part, at); at += part.byteLength; }
  return result;
}

function words(...values: number[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value));
  return bytes;
}

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

/** Packets `first` to `last` (exclusive) as an MP4 that presents the media samples `from` to `to`. */
export async function buildAacExcerpt(file: Blob, track: AacTrack, first: number, last: number, from: number, to: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  const packets = track.packets.slice(first, last);
  const shortLast = last === track.packets.length && track.lastDelta !== AAC_FRAME;
  const mediaDuration = packets.length * AAC_FRAME - (shortLast ? AAC_FRAME - track.lastDelta : 0);
  const duration = to - from;
  const rate = track.sampleRate;
  const full = words(0);
  const edit = track.hasEdit || first > 0 || last < track.packets.length
    ? [box('edts', box('elst', full, words(1, duration, from - first * AAC_FRAME, 0x10000)))] : [];
  const build = (dataStart: number) => box('moov',
    box('mvhd', full, words(0, 0, rate, duration, 0x10000, 0x01000000, 0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, 2)),
    box('trak',
      box('tkhd', words(3), words(0, 0, 1, 0, duration, 0, 0, 0, 0x01000000, ...MATRIX, 0, 0)),
      ...edit,
      box('mdia',
        box('mdhd', full, words(0, 0, rate, mediaDuration, 0x55c40000)),
        box('hdlr', full, words(0, 0x736f756e, 0, 0, 0), new Uint8Array(1)),
        box('minf',
          box('smhd', full, words(0)),
          box('dinf', box('dref', full, words(1), box('url ', words(1)))),
          box('stbl',
            track.description,
            box('stts', full, shortLast ? words(2, packets.length - 1, AAC_FRAME, 1, track.lastDelta) : words(1, packets.length, AAC_FRAME)),
            box('stsc', full, words(1, 1, packets.length, 1)),
            box('stsz', full, words(0, packets.length, ...packets.map(packet => packet.size))),
            box('stco', full, words(1, dataStart)))))));
  const dataStart = track.movie.typeBytes.byteLength + build(0).byteLength + 8;
  const dataBytes = packets.reduce((sum, packet) => sum + packet.size, 0);
  const result = new Uint8Array(dataStart + dataBytes);
  result.set(track.movie.typeBytes);
  result.set(build(dataStart), track.movie.typeBytes.byteLength);
  result.set(boxHeader('mdat', 8 + dataBytes), dataStart - 8);
  await copyChunks(file, packets, result, dataStart, signal);
  return result.buffer;
}
