import { projectDB } from '../projectDB';
import { getActiveRepositorySession } from '../project/repository/lifecycle/activeRepositorySession';
import { deleteProjectFrames, readProjectFrames, sourceHash, writeProjectFrames } from './projectFrames';
import type {
  SourceThumbnailFrame,
  StoredSourceThumbnailFrame as Frame,
  ThumbnailCacheLogger,
} from './types';
import { SOURCE_THUMBNAIL_GENERATION_VERSION as version } from './types';

function activeFolder() {
  const session = getActiveRepositorySession();
  if (session?.location.kind !== 'fsa') return null;
  return {
    root: session.location.handle,
    writable: session.opening.writable && !session.follower && !session.previousVersion,
  };
}

function matches(frame: Frame, hash?: string) {
  return frame.generationVersion === version &&
    (!hash || !frame.fileHash || sourceHash(frame.fileHash) === sourceHash(hash));
}

export class ThumbnailPersistentTier {
  private readonly log: ThumbnailCacheLogger;
  private readonly pending = new Map<string, Promise<void>>();

  constructor(log: ThumbnailCacheLogger) {
    this.log = log;
  }

  // A relink or manual rebuild must not race an older export to the same filename.
  private queue(id: string, operation: () => Promise<void>): Promise<void> {
    const job = (this.pending.get(id) ?? Promise.resolve()).then(operation).catch(error => {
      this.log.warn('Project thumbnail cache update failed', { mediaFileId: id, error });
    });
    this.pending.set(id, job);
    return job.finally(() => {
      if (this.pending.get(id) === job) this.pending.delete(id);
    });
  }

  // Capture the destination before any asynchronous media work. Never use a later project's folder.
  writer(mediaFileId: string, fileHash?: string) {
    const target = activeFolder();
    if (!target?.writable) return undefined;
    return (frames: Frame[]) => this.queue(mediaFileId, () =>
      writeProjectFrames(target.root, mediaFileId, fileHash, frames));
  }

  private async browserFrames(mediaFileId: string, fileHash?: string): Promise<Frame[]> {
    try {
      const byId = await projectDB.getSourceThumbnails(mediaFileId);
      const current = byId.filter(frame => matches(frame, fileHash));
      if (current.length || !fileHash) return current;
      const byHash = await projectDB.getSourceThumbnailsByHash(fileHash);
      const bySecond = new Map<number, Frame>();
      for (const frame of byHash) {
        if (matches(frame, fileHash)) {
          bySecond.set(frame.secondIndex, {
            ...frame, mediaFileId,
            id: mediaFileId + '_' + String(frame.secondIndex).padStart(6, '0'),
          });
        }
      }
      return [...bySecond.values()];
    } catch (error) {
      this.log.debug('IndexedDB thumbnail read failed', { mediaFileId, error });
      return [];
    }
  }

  async loadFrames(mediaFileId: string, fileHash?: string): Promise<SourceThumbnailFrame[] | null> {
    const target = activeFolder();
    const write = this.writer(mediaFileId, fileHash);
    const browser = await this.browserFrames(mediaFileId, fileHash);
    if (!target) return browser.length ? browser : null;

    let saved: Frame[] = [];
    try {
      await this.pending.get(mediaFileId);
      saved = await readProjectFrames(target.root, mediaFileId, fileHash);
    } catch (error) {
      this.log.warn('Project thumbnail cache read failed', { mediaFileId, error });
    }
    if (!saved.length && !browser.length) return null;

    // Partially populated browser caches (e.g. after a cancelled load) still need the missing seconds.
    const all = new Map(browser.map(frame => [frame.secondIndex, frame]));
    const recovered = saved.filter(frame => !all.has(frame.secondIndex));
    for (const frame of recovered) all.set(frame.secondIndex, frame);
    const frames = [...all.values()].toSorted((a, b) => a.secondIndex - b.secondIndex);

    if (recovered.length) {
      try {
        for (let i = 0; i < recovered.length; i += 250) {
          await projectDB.saveSourceThumbnailsBatch(recovered.slice(i, i + 250));
        }
      } catch (error) {
        // A browser quota failure should not prevent using the already decoded project cache.
        this.log.warn('Could not refill browser thumbnail cache', { mediaFileId, error });
      }
    }
    if (write && frames.length > saved.length) await write(frames);
    return frames;
  }

  async saveSourceThumbnailsBatch(frames: Frame[]): Promise<void> {
    try {
      await projectDB.saveSourceThumbnailsBatch(frames);
    } catch (error) {
      this.log.warn('Could not save browser thumbnails', { error });
    }
  }

  async deleteSource(mediaFileId: string): Promise<void> {
    const target = activeFolder();
    if (target?.writable) {
      await this.queue(mediaFileId, () => deleteProjectFrames(target.root, mediaFileId));
    }
    await projectDB.deleteSourceThumbnails(mediaFileId);
  }

  async clearAll(): Promise<void> {
    await projectDB.clearAllSourceThumbnails();
  }
}
