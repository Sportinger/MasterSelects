// Streaming ZIP writer for project archives of any size: stored entries (video does not compress),
// ZIP64 fields only where a size, offset or count needs them, so small archives stay classic ZIPs.
// Every local header carries the real CRC and sizes (no data descriptors): streaming readers such as
// fflate's Unzip find entry boundaries from the header instead of scanning stored video bytes.

import { RepositoryError } from '../contracts';
import { safePath, TRANSPORT_LIMITS } from './streamIO';

/** One archive entry with a known length. `open` may be called twice when the sink cannot patch. */
export interface SizedArchiveEntry {
  path: string;
  length: number;
  open(): AsyncIterable<Uint8Array>;
}

/** Sequential output. `patch` writes over already written bytes (a CRC field) without moving the end. */
export interface ZipSink {
  write(chunk: Uint8Array): Promise<void>;
  patch?(position: number, bytes: Uint8Array): Promise<void>;
}

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;
const VERSION_ZIP64 = 45;
const VERSION_CLASSIC = 20;
const UTF8_FLAG = 0x0800;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export class Crc32 {
  private value = 0xffffffff;
  update(bytes: Uint8Array): void {
    let c = this.value;
    for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
    this.value = c;
  }
  digest(): number { return (this.value ^ 0xffffffff) >>> 0; }
}

export interface DirectoryRecord { name: Uint8Array; crc: number; length: number; offset: number; zip64: boolean; }

function header(size: number): { bytes: Uint8Array; view: DataView } {
  const bytes = new Uint8Array(size);
  return { bytes, view: new DataView(bytes.buffer) };
}
function setUint64(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value % 0x100000000, true);
  view.setUint32(offset + 4, Math.floor(value / 0x100000000), true);
}

/** DOS date/time of the archive's creation, so unpacked files carry a sensible timestamp. */
function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** Exported for tests: the local header of one entry (ZIP64 extra field when its length needs it). */
export function encodeLocalHeader(record: DirectoryRecord, stamp: { time: number; day: number }): { bytes: Uint8Array; crcAt: number } {
  const extra = record.zip64 ? 20 : 0;
  const { bytes, view } = header(30 + record.name.length + extra);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, record.zip64 ? VERSION_ZIP64 : VERSION_CLASSIC, true);
  view.setUint16(6, UTF8_FLAG, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, stamp.time, true);
  view.setUint16(12, stamp.day, true);
  view.setUint32(14, record.crc, true);
  view.setUint32(18, record.zip64 ? MAX32 : record.length, true);
  view.setUint32(22, record.zip64 ? MAX32 : record.length, true);
  view.setUint16(26, record.name.length, true);
  view.setUint16(28, extra, true);
  bytes.set(record.name, 30);
  if (record.zip64) {
    const at = 30 + record.name.length;
    view.setUint16(at, 0x0001, true);
    view.setUint16(at + 2, 16, true);
    setUint64(view, at + 4, record.length);
    setUint64(view, at + 12, record.length);
  }
  return { bytes, crcAt: 14 };
}

function directoryEntry(record: DirectoryRecord, stamp: { time: number; day: number }): Uint8Array {
  const bigSize = record.length >= MAX32;
  const bigOffset = record.offset >= MAX32;
  const extra = bigSize || bigOffset ? 4 + (bigSize ? 16 : 0) + (bigOffset ? 8 : 0) : 0;
  const { bytes, view } = header(46 + record.name.length + extra);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(4, (3 << 8) | VERSION_ZIP64, true);
  view.setUint16(6, extra || record.zip64 ? VERSION_ZIP64 : VERSION_CLASSIC, true);
  view.setUint16(8, UTF8_FLAG, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, stamp.time, true);
  view.setUint16(14, stamp.day, true);
  view.setUint32(16, record.crc, true);
  view.setUint32(20, bigSize ? MAX32 : record.length, true);
  view.setUint32(24, bigSize ? MAX32 : record.length, true);
  view.setUint16(28, record.name.length, true);
  view.setUint16(30, extra, true);
  view.setUint32(38, (0o100644 << 16) >>> 0, true);
  view.setUint32(42, bigOffset ? MAX32 : record.offset, true);
  bytes.set(record.name, 46);
  if (extra) {
    let at = 46 + record.name.length;
    view.setUint16(at, 0x0001, true);
    view.setUint16(at + 2, extra - 4, true);
    at += 4;
    if (bigSize) { setUint64(view, at, record.length); setUint64(view, at + 8, record.length); at += 16; }
    if (bigOffset) setUint64(view, at, record.offset);
  }
  return bytes;
}

function endRecords(count: number, directoryOffset: number, directoryBytes: number): Uint8Array {
  const zip64 = count >= MAX16 || directoryOffset >= MAX32 || directoryBytes >= MAX32;
  const { bytes, view } = header((zip64 ? 56 + 20 : 0) + 22);
  let at = 0;
  if (zip64) {
    const recordOffset = directoryOffset + directoryBytes;
    view.setUint32(0, 0x06064b50, true);
    setUint64(view, 4, 44);
    view.setUint16(12, (3 << 8) | VERSION_ZIP64, true);
    view.setUint16(14, VERSION_ZIP64, true);
    setUint64(view, 24, count);
    setUint64(view, 32, count);
    setUint64(view, 40, directoryBytes);
    setUint64(view, 48, directoryOffset);
    view.setUint32(56, 0x07064b50, true);
    setUint64(view, 64, recordOffset);
    view.setUint32(72, 1, true);
    at = 76;
  }
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 8, Math.min(count, MAX16), true);
  view.setUint16(at + 10, Math.min(count, MAX16), true);
  view.setUint32(at + 12, Math.min(directoryBytes, MAX32), true);
  view.setUint32(at + 16, Math.min(directoryOffset, MAX32), true);
  return bytes;
}

async function* bounded(source: AsyncIterable<Uint8Array>, signal?: AbortSignal): AsyncGenerator<Uint8Array> {
  for await (const chunk of source) {
    for (let offset = 0; offset < chunk.length; offset += TRANSPORT_LIMITS.chunkBytes) {
      if (signal?.aborted) throw new RepositoryError('cancelled', 'Archive export cancelled');
      yield chunk.subarray(offset, offset + TRANSPORT_LIMITS.chunkBytes);
    }
  }
}

/**
 * Writes `entries` in order. Memory stays at one transport chunk plus the central directory (about
 * 100 bytes per entry), whatever the entry sizes. With `sink.patch` every entry is read once and its CRC
 * is filled in afterwards; without it, each entry is read twice (CRC first, then the bytes).
 */
export async function writeZip64(entries: AsyncIterable<SizedArchiveEntry>, sink: ZipSink, signal?: AbortSignal): Promise<{ bytes: number; entries: number }> {
  const stamp = dosDateTime(new Date());
  const directory: DirectoryRecord[] = [];
  const names = new Set<string>();
  const encoder = new TextEncoder();
  let position = 0;
  const emit = async (bytes: Uint8Array) => { await sink.write(bytes); position += bytes.length; };
  for await (const entry of entries) {
    if (signal?.aborted) throw new RepositoryError('cancelled', 'Archive export cancelled');
    const path = safePath(entry.path);
    if (names.has(path)) throw new RepositoryError('corrupt', `Duplicate archive entry: ${path}`);
    if (directory.length >= TRANSPORT_LIMITS.zipEntries) throw new RepositoryError('budget', 'ZIP directory entry budget exceeded');
    if (!Number.isSafeInteger(entry.length) || entry.length < 0) throw new RepositoryError('corrupt', `Invalid archive entry length: ${path}`);
    names.add(path);
    const name = encoder.encode(path);
    if (name.length > MAX16) throw new RepositoryError('budget', 'ZIP filename exceeds 65535 bytes');
    const record: DirectoryRecord = { name, crc: 0, length: entry.length, offset: position, zip64: entry.length >= MAX32 };
    if (!sink.patch) {
      const crc = new Crc32(); let length = 0;
      for await (const chunk of bounded(entry.open(), signal)) { crc.update(chunk); length += chunk.length; }
      if (length !== entry.length) throw new RepositoryError('conflict', `Archive entry changed size while reading: ${path}`);
      record.crc = crc.digest();
    }
    const local = encodeLocalHeader(record, stamp);
    await emit(local.bytes);
    const crc = new Crc32(); let length = 0;
    for await (const chunk of bounded(entry.open(), signal)) {
      length += chunk.length;
      if (length > entry.length) throw new RepositoryError('conflict', `Archive entry grew while writing: ${path}`);
      crc.update(chunk); await emit(chunk);
    }
    if (length !== entry.length) throw new RepositoryError('conflict', `Archive entry shrank while writing: ${path}`);
    const digest = crc.digest();
    if (sink.patch) {
      const field = new Uint8Array(4); new DataView(field.buffer).setUint32(0, digest, true);
      await sink.patch(record.offset + local.crcAt, field);
      record.crc = digest;
    } else if (digest !== record.crc) throw new RepositoryError('conflict', `Archive entry changed while writing: ${path}`);
    directory.push(record);
  }
  const directoryOffset = position;
  for (const record of directory) await emit(directoryEntry(record, stamp));
  await emit(endRecords(directory.length, directoryOffset, position - directoryOffset));
  return { bytes: position, entries: directory.length };
}
