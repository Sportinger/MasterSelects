// @vitest-environment node
import { crc32 } from 'node:zlib';
import { Blob } from 'node:buffer';
import { Unzip, UnzipPassThrough } from 'fflate';
import { describe, expect, it } from 'vitest';
import { encodeLocalHeader, writeZip64, type SizedArchiveEntry, type ZipSink } from '../../src/services/project/repository/archive/zip64Writer';
import { extractZip } from '../../src/services/project/repository/archive/streamZip';
import { probeRepositoryArchiveManifest } from '../../src/services/project/repository/archive/archiveManifestProbe';

const pattern = (length: number, seed: number) => Uint8Array.from({ length }, (_, index) => (index * 31 + seed) % 251);
const entry = (path: string, bytes: Uint8Array): SizedArchiveEntry => ({ path, length: bytes.length, open: async function* () { yield bytes; } });
async function* list(entries: SizedArchiveEntry[]) { yield* entries; }

/** A file-like sink: sequential writes plus positional patches, like FileSystemWritableFileStream. */
function memorySink(withPatch: boolean) {
  let bytes = new Uint8Array(1024); let length = 0; let largestWrite = 0;
  const ensure = (size: number) => { if (size <= bytes.length) return; const next = new Uint8Array(Math.max(size, bytes.length * 2)); next.set(bytes.subarray(0, length)); bytes = next; };
  const sink: ZipSink = {
    async write(chunk) { ensure(length + chunk.length); bytes.set(chunk, length); length += chunk.length; largestWrite = Math.max(largestWrite, chunk.length); },
    ...(withPatch ? { async patch(position: number, data: Uint8Array) { bytes.set(data, position); } } : {}),
  };
  return { sink, result: () => bytes.slice(0, length), largestWrite: () => largestWrite };
}
async function* source(bytes: Uint8Array, size = 256 * 1024) { for (let offset = 0; offset < bytes.length; offset += size) yield bytes.subarray(offset, offset + size); }
async function extractAll(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  await extractZip(source(bytes), async item => {
    const parts: Uint8Array[] = []; for await (const chunk of item.chunks) parts.push(chunk.slice());
    files.set(item.path, new Uint8Array(await new Blob(parts).arrayBuffer()));
  }, undefined, { stallMs: 5_000 });
  return files;
}
/** CRC of every entry as recorded in the central directory (classic, small archives). */
function directoryCrcs(zip: Uint8Array): Map<string, number> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength); const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  let offset = view.getUint32(end + 16, true); const result = new Map<string, number>();
  for (let index = 0; index < view.getUint16(end + 10, true); index += 1) {
    const nameLength = view.getUint16(offset + 28, true);
    result.set(new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength)), view.getUint32(offset + 16, true));
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  return result;
}

describe('gather: streamed ZIP64 project archives', () => {
  for (const withPatch of [true, false]) {
    it(`writes a classic, readable ZIP with correct CRCs ${withPatch ? 'by patching the header' : 'by reading each entry twice'}`, async () => {
      const files: Array<[string, Uint8Array]> = [['archive-manifest.json', new TextEncoder().encode('{"format":"masterselects-repository-archive"}')], ['.masterselects/artifacts/a.blob', pattern(700_000, 3)], ['empty.bin', new Uint8Array()]];
      const out = memorySink(withPatch);
      await writeZip64(list(files.map(([path, bytes]) => entry(path, bytes))), out.sink);
      const zip = out.result();
      const crcs = directoryCrcs(zip);
      for (const [path, bytes] of files) expect(crcs.get(path)).toBe(crc32(bytes));
      const extracted = await extractAll(zip);
      for (const [path, bytes] of files) expect(extracted.get(path)).toEqual(bytes);
    });
  }

  it('switches to ZIP64 end records beyond 65535 entries; the probe and the reader follow them', async () => {
    const count = 65_540;
    const manifest = new TextEncoder().encode(JSON.stringify({ format: 'masterselects-repository-archive', projectName: 'Many files' }));
    async function* many(): AsyncGenerator<SizedArchiveEntry> {
      yield entry('archive-manifest.json', manifest);
      for (let index = 1; index < count; index += 1) yield entry(`.masterselects/segments/${index}.bin`, Uint8Array.of(index % 256));
    }
    const out = memorySink(true);
    const written = await writeZip64(many(), out.sink);
    expect(written.entries).toBe(count);
    const zip = out.result();
    const view = new DataView(zip.buffer);
    expect(view.getUint16(zip.length - 22 + 10, true)).toBe(0xffff);
    expect(view.getUint32(zip.length - 22 - 20, true)).toBe(0x07064b50);
    const probe = await probeRepositoryArchiveManifest(new Blob([zip]) as unknown as globalThis.Blob);
    expect(probe).toMatchObject({ kind: 'repository-archive', manifest: { projectName: 'Many files' } });
    let seen = 0; let last = '';
    await extractZip(source(zip), async item => { seen += 1; last = item.path; for await (const chunk of item.chunks) void chunk; }, undefined, { stallMs: 10_000 });
    expect(seen).toBe(count);
    expect(last).toBe(`.masterselects/segments/${count - 1}.bin`);
  }, 60_000);

  it('describes an entry over 4 GB with a ZIP64 extra field that a streaming reader understands', () => {
    const length = 5_000_000_000;
    const header = encodeLocalHeader({ name: new TextEncoder().encode('.masterselects/artifacts/huge.blob'), crc: 0x12345678, length, offset: 0, zip64: true }, { time: 0, day: 33 }).bytes;
    const unzip = new Unzip(); unzip.register(UnzipPassThrough);
    const sizes: Array<number | undefined> = [];
    unzip.onfile = file => { sizes.push(file.size, file.originalSize); file.ondata = () => {}; file.start(); };
    unzip.push(header, false); unzip.push(new Uint8Array(64), false);
    expect(sizes).toEqual([length, length]);
  });

  it('streams a large entry in bounded pieces and never holds it whole', async () => {
    const length = 48 * 1024 * 1024;
    const big: SizedArchiveEntry = { path: 'big.bin', length, open: async function* () { for (let offset = 0; offset < length; offset += 16 * 1024 * 1024) yield new Uint8Array(16 * 1024 * 1024).fill(7); } };
    let total = 0; let largest = 0;
    await writeZip64(list([big]), { async write(chunk) { total += chunk.length; largest = Math.max(largest, chunk.length); }, async patch() {} });
    expect(total).toBeGreaterThan(length);
    expect(largest).toBeLessThanOrEqual(256 * 1024);
  }, 60_000);

  it('fails instead of writing a wrong archive when a source changes size while it is written', async () => {
    const lying: SizedArchiveEntry = { path: 'changed.bin', length: 10, open: async function* () { yield new Uint8Array(12); } };
    await expect(writeZip64(list([lying]), memorySink(true).sink)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('rejects duplicate and unsafe entry paths', async () => {
    await expect(writeZip64(list([entry('a.bin', new Uint8Array(1)), entry('a.bin', new Uint8Array(1))]), memorySink(true).sink)).rejects.toMatchObject({ code: 'corrupt' });
    await expect(writeZip64(list([entry('../escape.bin', new Uint8Array(1))]), memorySink(true).sink)).rejects.toMatchObject({ code: 'corrupt' });
  });
});
