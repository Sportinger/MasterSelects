import type { ParallelDecodeClipInfo } from './clipWindow';
import { parseMP4TrackInfo, type ParallelDecodeParseResult } from './mp4Parsing';

interface SharedSource {
  users: Set<string>;
  result: Promise<ParallelDecodeParseResult>;
}

/**
 * Parsed samples per source file, shared by every clip that plays it. Each clip
 * used to read and demux the whole file again: eight screens with one video held
 * it sixteen times (file bytes plus sample copies). An entry lives as long as a
 * clip inside the export window uses it.
 */
export class SharedParsedSources {
  private readonly sources = new Map<string, SharedSource>();
  private readonly parse: typeof parseMP4TrackInfo;

  constructor(parse: typeof parseMP4TrackInfo = parseMP4TrackInfo) {
    this.parse = parse;
  }

  acquire(clipInfo: ParallelDecodeClipInfo): Promise<ParallelDecodeParseResult> {
    const key = clipInfo.sourceKey ?? `clip:${clipInfo.clipId}`;
    let source = this.sources.get(key);
    if (!source) {
      const created: SharedSource = { users: new Set(), result: this.load(clipInfo) };
      this.sources.set(key, created);
      // A failed load must not be handed to the next clip.
      created.result.catch(() => {
        if (this.sources.get(key) === created) this.sources.delete(key);
      });
      source = created;
    }
    source.users.add(clipInfo.clipId);
    return source.result;
  }

  release(clipInfo: ParallelDecodeClipInfo): void {
    const key = clipInfo.sourceKey ?? `clip:${clipInfo.clipId}`;
    const source = this.sources.get(key);
    if (source?.users.delete(clipInfo.clipId) && source.users.size === 0) this.sources.delete(key);
  }

  clear(): void {
    this.sources.clear();
  }

  private async load(clipInfo: ParallelDecodeClipInfo): Promise<ParallelDecodeParseResult> {
    const fileData = clipInfo.fileData ?? await clipInfo.loadFileData?.();
    if (!fileData) {
      throw new Error(`FAST export failed: Could not load file data for clip "${clipInfo.clipName}".`);
    }
    return this.parse({ ...clipInfo, fileData });
  }
}
