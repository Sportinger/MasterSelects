// The audio of a large MP4/MOV as a small file of its own.
//
// decodeAudioData takes a complete file in memory, so a recording of several hundred MB was read
// whole (twice, with copies) to decode a few MB of audio. This builds the same container without
// its other tracks: every box of the audio track (codec setup, sample tables, edit list) is kept
// byte for byte and only the chunk offsets point to the new, gapless sample data. The decoder
// therefore sees the same packets with the same timing and returns the same samples.

import { scanMp4TopLevelBoxes } from '../../../engine/webcodecs/fileSampleData';
import { readBlobAsArrayBuffer } from '../../../importers/fileIdentity';

/** Smaller files are cheap to read whole and keep doing so. */
export const AUDIO_ONLY_MIN_SOURCE_BYTES = 64 * 1024 * 1024;
/** Chromium cannot read a larger file whole, so its audio has always come from the container decoder. */
export const AUDIO_ONLY_MAX_SOURCE_BYTES = 2 ** 31;
/** Sample tables of a multi-hour recording stay far below this; more means a damaged header. */
const MAX_MOOV_BYTES = 256 * 1024 * 1024;
/** Neighbouring audio chunks with less than this between them are fetched in one read. */
const MAX_READ_GAP_BYTES = 256 * 1024;
const MAX_READ_BYTES = 8 * 1024 * 1024;
const PARALLEL_READS = 4;

interface Box { type: string; start: number; body: number; end: number }
interface Chunk { offset: number; size: number }

function typeAt(view: DataView, at: number): string {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

function childBoxes(view: DataView, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  for (let at = start; at + 8 <= end;) {
    const declared = view.getUint32(at);
    const body = at + (declared === 1 ? 16 : 8);
    const size = declared === 1 ? Number(view.getBigUint64(at + 8)) : declared === 0 ? end - at : declared;
    // QuickTime user data may end with a 32-bit zero instead of a box.
    if (size < body - at || at + size > end) throw new Error(`Invalid "${typeAt(view, at + 4)}" box`);
    boxes.push({ type: typeAt(view, at + 4), start: at, body, end: at + size });
    at += size;
  }
  return boxes;
}

function descend(view: DataView, box: Box | undefined, ...path: string[]): Box | undefined {
  return path.reduce<Box | undefined>(
    (parent, type) => parent && childBoxes(view, parent.body, parent.end).find(child => child.type === type),
    box,
  );
}

function handlerType(view: DataView, track: Box): string | null {
  const handler = descend(view, track, 'mdia', 'hdlr');
  return handler ? typeAt(view, handler.body + 8) : null;
}

/** Bytes of one sample when the table states one size for all; null when it does not say. */
function uniformSampleBytes(view: DataView, description: Box, fixedSize: number): number | null {
  const entry = description.body + 8;
  const version = view.getUint16(entry + 16);
  // QuickTime sound description 1: uncompressed audio often states "1" in the size table and the real frame size here.
  if (version === 1) {
    const samplesPerPacket = view.getUint32(entry + 36);
    const bytesPerFrame = view.getUint32(entry + 44);
    return samplesPerPacket > 0 && bytesPerFrame > 0 && bytesPerFrame % samplesPerPacket === 0 ? bytesPerFrame / samplesPerPacket : null;
  }
  if (version !== 0) return null;
  const frameBytes = view.getUint16(entry + 24) * Math.ceil(view.getUint16(entry + 26) / 8);
  return fixedSize >= frameBytes ? fixedSize : null;
}

/** File position and byte length of every chunk of the track; null when the tables cannot describe them. */
function readChunks(view: DataView, sampleTable: Box): Chunk[] | null {
  const tables = childBoxes(view, sampleTable.body, sampleTable.end);
  const find = (type: string) => tables.find(box => box.type === type);
  const offsets = find('stco') ?? find('co64');
  const sizes = find('stsz');
  const layout = find('stsc');
  const description = find('stsd');
  if (!offsets || !sizes || !layout || !description || view.getUint32(description.body + 4) !== 1) return null;
  const fixedSize = view.getUint32(sizes.body + 4);
  const uniform = fixedSize === 0 ? 0 : uniformSampleBytes(view, description, fixedSize);
  if (uniform === null) return null;
  const sampleCount = view.getUint32(sizes.body + 8);
  const runCount = view.getUint32(layout.body + 4);
  const chunkCount = view.getUint32(offsets.body + 4);
  const wide = offsets.type === 'co64';
  if (runCount === 0 || sampleCount === 0) return null;

  const chunks: Chunk[] = [];
  let sample = 0;
  let run = 0;
  for (let index = 0; index < chunkCount; index += 1) {
    while (run + 1 < runCount && view.getUint32(layout.body + 8 + (run + 1) * 12) <= index + 1) run += 1;
    const end = Math.min(sampleCount, sample + view.getUint32(layout.body + 8 + run * 12 + 4));
    let size = (end - sample) * uniform;
    if (uniform > 0) sample = end;
    for (; sample < end; sample += 1) size += view.getUint32(sizes.body + 12 + sample * 4);
    const at = offsets.body + 8 + index * (wide ? 8 : 4);
    chunks.push({ offset: wide ? Number(view.getBigUint64(at)) : view.getUint32(at), size });
  }
  return sample === sampleCount ? chunks : null;
}

/** Copies the chunks back to back into `target`, reading only their surroundings from the file. */
async function copyChunks(file: Blob, chunks: readonly Chunk[], target: Uint8Array, start: number, signal?: AbortSignal): Promise<void> {
  const reads: { from: number; to: number; parts: { offset: number; size: number; at: number }[] }[] = [];
  let at = start;
  for (const { offset, size } of chunks) {
    const current = reads.at(-1);
    const part = { offset, size, at };
    at += size;
    if (current && offset >= current.to && offset - current.to <= MAX_READ_GAP_BYTES && offset + size - current.from <= MAX_READ_BYTES) {
      current.parts.push(part);
      current.to = offset + size;
    } else {
      reads.push({ from: offset, to: offset + size, parts: [part] });
    }
  }
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL_READS }, async () => {
    while (next < reads.length) {
      signal?.throwIfAborted();
      const read = reads[next++]!;
      const bytes = new Uint8Array(await readBlobAsArrayBuffer(file.slice(read.from, read.to)));
      for (const part of read.parts) target.set(bytes.subarray(part.offset - read.from, part.offset - read.from + part.size), part.at);
    }
  }));
}

function boxHeader(type: string, size: number): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(8);
  new DataView(header.buffer).setUint32(0, size);
  for (let index = 0; index < 4; index += 1) header[4 + index] = type.charCodeAt(index);
  return header;
}

/**
 * The file reduced to its audio tracks, or null when that does not apply: no MP4/MOV, fragmented,
 * nothing to leave out, sample tables that do not describe the data. The caller then uses the source itself.
 * All audio tracks stay, in order, so the decoder picks the same one as in the whole file.
 */
export async function readAudioOnlyContainer(file: Blob, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  const head = new DataView(await readBlobAsArrayBuffer(file.slice(0, 8)));
  if (head.byteLength < 8 || !['ftyp', 'wide', 'moov', 'mdat', 'free', 'skip'].includes(typeAt(head, 4))) return null;
  const top = await scanMp4TopLevelBoxes(file);
  signal?.throwIfAborted();
  const movieBox = top.find(box => box.type === 'moov');
  if (!movieBox || movieBox.size > MAX_MOOV_BYTES || top.some(box => box.type === 'moof')) return null;

  const source = new Uint8Array(await readBlobAsArrayBuffer(file.slice(movieBox.start, movieBox.start + movieBox.size)));
  signal?.throwIfAborted();
  const view = new DataView(source.buffer);
  const [movie] = childBoxes(view, 0, source.byteLength);
  if (!movie) return null;
  const children = childBoxes(view, movie.body, movie.end);
  const header = children.find(box => box.type === 'mvhd');
  const allTracks = children.filter(box => box.type === 'trak');
  const audioTracks = allTracks.filter(track => handlerType(view, track) === 'soun');
  if (!header || audioTracks.length === 0 || audioTracks.length === allTracks.length || children.some(box => box.type === 'mvex')) return null;

  const tracks: { box: Box; offsets: Box; chunks: Chunk[] }[] = [];
  for (const box of audioTracks) {
    const sampleTable = descend(view, box, 'mdia', 'minf', 'stbl');
    const chunks = sampleTable && readChunks(view, sampleTable);
    if (!sampleTable || !chunks || chunks.some(chunk => chunk.offset + chunk.size > file.size)) return null;
    const offsets = childBoxes(view, sampleTable.body, sampleTable.end).find(table => table.type === 'stco' || table.type === 'co64')!;
    tracks.push({ box, offsets, chunks });
  }
  // Chunks of one file never overlap; if they seem to, the sizes were misread.
  const ordered = tracks.flatMap(track => track.chunks).toSorted((left, right) => left.offset - right.offset);
  if (ordered.some((chunk, index) => index > 0 && ordered[index - 1]!.offset + ordered[index - 1]!.size > chunk.offset)) return null;

  const typeBox = top.find(box => box.type === 'ftyp');
  const typeBytes = typeBox
    ? new Uint8Array(await readBlobAsArrayBuffer(file.slice(typeBox.start, typeBox.start + typeBox.size)))
    : new Uint8Array();
  const kept = [header, ...audioTracks];
  const movieSize = 8 + kept.reduce((sum, box) => sum + box.end - box.start, 0);
  const dataStart = typeBytes.byteLength + movieSize + 8;
  const audioBytes = ordered.reduce((sum, chunk) => sum + chunk.size, 0);
  if (dataStart + audioBytes >= 2 ** 31) return null;

  const result = new Uint8Array(dataStart + audioBytes);
  const output = new DataView(result.buffer);
  result.set(typeBytes, 0);
  result.set(boxHeader('moov', movieSize), typeBytes.byteLength);
  result.set(boxHeader('mdat', 8 + audioBytes), dataStart - 8);
  let at = typeBytes.byteLength + 8;
  const movedTo = new Map<Box, number>();
  for (const box of kept) {
    result.set(source.subarray(box.start, box.end), at);
    movedTo.set(box, at);
    at += box.end - box.start;
  }
  // The data keeps the order of the source, so reads stay sequential and tracks stay interleaved.
  const positions = new Map<Chunk, number>();
  let position = dataStart;
  for (const chunk of ordered) {
    positions.set(chunk, position);
    position += chunk.size;
  }
  for (const { box, offsets, chunks } of tracks) {
    const table = movedTo.get(box)! + (offsets.body - box.start) + 8;
    chunks.forEach((chunk, index) => {
      if (offsets.type === 'co64') output.setBigUint64(table + index * 8, BigInt(positions.get(chunk)!));
      else output.setUint32(table + index * 4, positions.get(chunk)!);
    });
  }
  await copyChunks(file, ordered, result, dataStart, signal);
  return result.buffer;
}
