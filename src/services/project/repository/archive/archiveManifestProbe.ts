// Reads `archive-manifest.json` straight from a .msproj file's ZIP central directory, without
// extracting or copying the archive. Importers use it to name a project before restoring it.

import { inflateSync } from 'fflate';
import { readBlobAsArrayBuffer } from '../../../../importers/fileIdentity';
import type { RepositoryArchiveManifest } from './archiveManifest';

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const END_RECORD_BYTES = 22;
const MAX_COMMENT_BYTES = 0xffff;
const MAX_DIRECTORY_BYTES = 32 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MANIFEST_PATH = 'archive-manifest.json';

export type ArchiveManifestProbe =
  | { kind: 'repository-archive'; manifest: RepositoryArchiveManifest }
  /** Not a repository archive (an old-format package), or no readable manifest: the reason says which. */
  | { kind: 'none'; reason: string };

async function bytesOf(file: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await readBlobAsArrayBuffer(file.slice(start, end)));
}

function findEndOfDirectory(tail: DataView): number {
  for (let offset = tail.byteLength - END_RECORD_BYTES; offset >= 0; offset -= 1) {
    if (tail.getUint32(offset, true) === END_OF_DIRECTORY) return offset;
  }
  return -1;
}

async function readEntry(file: Blob, method: number, compressedSize: number, size: number, localOffset: number): Promise<Uint8Array | string> {
  if (size > MAX_MANIFEST_BYTES || compressedSize > MAX_MANIFEST_BYTES) return 'manifest exceeds its size budget';
  if (localOffset + 30 > file.size) return 'manifest entry lies outside the file';
  const local = await bytesOf(file, localOffset, localOffset + 30);
  if (local.getUint32(0, true) !== LOCAL_HEADER) return 'manifest entry has no local header';
  const dataStart = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  if (dataStart + compressedSize > file.size) return 'manifest data lies outside the file';
  const data = new Uint8Array(await readBlobAsArrayBuffer(file.slice(dataStart, dataStart + compressedSize)));
  if (method === 0) return data;
  if (method === 8) return inflateSync(data, { out: new Uint8Array(size) });
  return `manifest uses unsupported ZIP method ${method}`;
}

const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END = 0x06064b50;
const MAX32 = 0xffffffff;
const uint64 = (view: DataView, offset: number) => view.getUint32(offset, true) + view.getUint32(offset + 4, true) * 0x100000000;

async function readZip64End(file: Blob, classicEnd: number): Promise<{ entries: number; directoryBytes: number; directoryOffset: number } | string> {
  if (classicEnd < 20) return 'ZIP64 locator is missing';
  const locator = await bytesOf(file, classicEnd - 20, classicEnd);
  if (locator.getUint32(0, true) !== ZIP64_LOCATOR) return 'ZIP64 locator is missing';
  const recordOffset = uint64(locator, 8);
  if (recordOffset + 56 > file.size) return 'ZIP64 end record lies outside the file';
  const record = await bytesOf(file, recordOffset, recordOffset + 56);
  if (record.getUint32(0, true) !== ZIP64_END) return 'ZIP64 end record is damaged';
  return { entries: uint64(record, 32), directoryBytes: uint64(record, 40), directoryOffset: uint64(record, 48) };
}

/** Sizes and offset of a directory entry, taking 64-bit values from its ZIP64 extra field where marked. */
function zip64EntrySizes(directory: DataView, extraStart: number, extraLength: number, compressed: number, size: number, offset: number) {
  const result = { compressed, size, offset };
  if (compressed !== MAX32 && size !== MAX32 && offset !== MAX32) return result;
  for (let at = extraStart; at + 4 <= extraStart + extraLength;) {
    const id = directory.getUint16(at, true); const length = directory.getUint16(at + 2, true);
    if (id === 0x0001) {
      let field = at + 4;
      if (size === MAX32) { result.size = uint64(directory, field); field += 8; }
      if (compressed === MAX32) { result.compressed = uint64(directory, field); field += 8; }
      if (offset === MAX32) result.offset = uint64(directory, field);
      return result;
    }
    at += 4 + length;
  }
  return result;
}

/** Finds and parses the repository archive manifest; never throws for malformed or foreign files. */
export async function probeRepositoryArchiveManifest(file: Blob): Promise<ArchiveManifestProbe> {
  try {
    if (file.size < END_RECORD_BYTES) return { kind: 'none', reason: 'file is too small to be a ZIP archive' };
    const tailStart = Math.max(0, file.size - END_RECORD_BYTES - MAX_COMMENT_BYTES);
    const tail = await bytesOf(file, tailStart, file.size);
    const end = findEndOfDirectory(tail);
    if (end < 0) return { kind: 'none', reason: 'no ZIP directory found' };
    let entries = tail.getUint16(end + 10, true);
    let directoryBytes = tail.getUint32(end + 12, true);
    let directoryOffset = tail.getUint32(end + 16, true);
    if (entries === 0xffff || directoryBytes === 0xffffffff || directoryOffset === 0xffffffff) {
      // ZIP64: the locator right before the classic end record points to the 64-bit end record.
      const zip64 = await readZip64End(file, tailStart + end);
      if (typeof zip64 === 'string') return { kind: 'none', reason: zip64 };
      ({ entries, directoryBytes, directoryOffset } = zip64);
    }
    if (directoryBytes > MAX_DIRECTORY_BYTES || directoryOffset + directoryBytes > file.size) return { kind: 'none', reason: 'ZIP directory is out of bounds' };
    const directory = await bytesOf(file, directoryOffset, directoryOffset + directoryBytes);
    const decoder = new TextDecoder();
    for (let offset = 0, index = 0; index < entries && offset + 46 <= directory.byteLength; index += 1) {
      if (directory.getUint32(offset, true) !== DIRECTORY_ENTRY) return { kind: 'none', reason: 'ZIP directory is damaged' };
      const nameLength = directory.getUint16(offset + 28, true);
      const next = offset + 46 + nameLength + directory.getUint16(offset + 30, true) + directory.getUint16(offset + 32, true);
      const name = decoder.decode(new Uint8Array(directory.buffer, directory.byteOffset + offset + 46, nameLength));
      if (name === MANIFEST_PATH) {
        const sizes = zip64EntrySizes(directory, offset + 46 + nameLength, directory.getUint16(offset + 30, true),
          directory.getUint32(offset + 20, true), directory.getUint32(offset + 24, true), directory.getUint32(offset + 42, true));
        const bytes = await readEntry(file, directory.getUint16(offset + 10, true), sizes.compressed, sizes.size, sizes.offset);
        if (typeof bytes === 'string') return { kind: 'none', reason: bytes };
        const manifest = JSON.parse(decoder.decode(bytes)) as RepositoryArchiveManifest;
        if (manifest?.format !== 'masterselects-repository-archive') return { kind: 'none', reason: 'manifest has an unknown format' };
        return { kind: 'repository-archive', manifest };
      }
      offset = next;
    }
    return { kind: 'none', reason: 'archive has no repository manifest' };
  } catch (error) {
    return { kind: 'none', reason: `manifest could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** The project name an archive records, or null when it predates the field or is not a repository archive. */
export function archiveManifestProjectName(probe: ArchiveManifestProbe): string | null {
  if (probe.kind !== 'repository-archive') return null;
  const name = probe.manifest.projectName;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}
