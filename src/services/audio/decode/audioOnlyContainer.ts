// The audio of a large MP4/MOV as a small file of its own.
//
// decodeAudioData takes a complete file in memory, so a recording of several hundred MB was read
// whole (twice, with copies) to decode a few MB of audio. This builds the same container without
// its other tracks: every box of the audio track (codec setup, sample tables, edit list) is kept
// byte for byte and only the chunk offsets point to the new, gapless sample data. The decoder
// therefore sees the same packets with the same timing and returns the same samples.

import {
  boxHeader, childBoxes, copyChunks, descend, readChunks, readMp4Movie, type Box, type Chunk,
} from './mp4AudioTables';

/** Smaller files are cheap to read whole and keep doing so. */
export const AUDIO_ONLY_MIN_SOURCE_BYTES = 64 * 1024 * 1024;
/** Chromium cannot read a larger file whole, so its audio has always come from the container decoder. */
export const AUDIO_ONLY_MAX_SOURCE_BYTES = 2 ** 31;

/**
 * The file reduced to its audio tracks, or null when that does not apply: no MP4/MOV, fragmented,
 * nothing to leave out, sample tables that do not describe the data. The caller then uses the source itself.
 * All audio tracks stay, in order, so the decoder picks the same one as in the whole file.
 */
export async function readAudioOnlyContainer(file: Blob, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  const loaded = await readMp4Movie(file, signal);
  if (!loaded || loaded.audioTracks.length === loaded.trackCount) return null;
  const { source, view, header, audioTracks, typeBytes } = loaded;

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
