// mediabunny's BlobSource for files the editor reads, without the unhandled rejection of a failed read-ahead.
//
// BlobSource reads ahead of the decoder in background workers. When reading the file fails (the file was
// changed, moved or deleted on disk after it was picked, or its permission was revoked), a worker that only
// read ahead has nobody waiting for its bytes, and mediabunny rethrows the error "so it doesn't get
// swallowed": an unhandled rejection without a stack, "TypeError: network error" in Chrome (production
// 3.4.4, after the HEVC provider had already reported the same failure for the clip). Here such a
// read-ahead failure is a warning; the next read that needs those bytes runs the worker again, fails, and
// reports the error to its caller as before.

import { BlobSource, type BlobSourceOptions } from 'mediabunny';
import { Logger } from '../logger';

const log = Logger.create('FileBlobSource');

/** The parts of mediabunny's internal read worker this module touches. */
interface ReadWorker {
  running: boolean;
  pendingSlices: unknown[];
}

type RunWorker = (this: BlobSource, worker: ReadWorker) => Promise<void>;

const baseRunWorker = (BlobSource.prototype as unknown as { _runWorker?: RunWorker })._runWorker;

/** False when a mediabunny update renamed the internal worker; the source then behaves like BlobSource. */
export const FILE_BLOB_SOURCE_GUARDS_READ_AHEAD = typeof baseRunWorker === 'function';

export class FileBlobSource extends BlobSource {
  constructor(file: Blob, options?: BlobSourceOptions) {
    super(file, options);
  }
}

if (baseRunWorker) {
  Object.defineProperty(FileBlobSource.prototype, '_runWorker', {
    configurable: true,
    writable: true,
    value: async function runWorker(this: FileBlobSource, worker: ReadWorker): Promise<void> {
      try {
        await baseRunWorker.call(this, worker);
      } catch (error) {
        if (worker.pendingSlices.length > 0) throw error;
        worker.running = false;
        log.warn('Reading ahead in a media file failed; the next read that needs these bytes reports it', {
          name: error instanceof Error ? error.name : typeof error,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
  });
} else {
  log.warn('mediabunny BlobSource has no _runWorker: read-ahead failures of media files stay unhandled rejections');
}
