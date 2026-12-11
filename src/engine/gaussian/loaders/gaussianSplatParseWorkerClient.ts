import type {
  GaussianSplatAsset,
  GaussianSplatFormat,
  GaussianSplatLoadOptions,
  GaussianSplatLoadProgress,
} from './types.ts';
import { msg } from '../../../i18n';

/** Progress messages of the splat parse worker. The worker loads no language, so they are marked here and the
 * interface translates them with t(message). */
export const SPLAT_PARSE_PROGRESS_MESSAGES = [
  msg('Reading splat file'), msg('Converting splat tables'), msg('Sorting splats'), msg('Building splat buffers'),
  msg('Parsing point-cloud PLY'), msg('Normalizing scene basis'),
] as const;

type ParseWorkerResponse =
  | { type: 'progress'; progress: GaussianSplatLoadProgress }
  | { type: 'complete'; asset: GaussianSplatAsset }
  | { type: 'error'; message: string };

export class GaussianSplatParseWorkerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GaussianSplatParseWorkerUnavailableError';
  }
}

export function canUseGaussianSplatParseWorker(): boolean {
  return typeof window !== 'undefined' && typeof Worker !== 'undefined';
}

export function loadGaussianSplatAssetInWorker(
  file: File,
  format?: GaussianSplatFormat,
  options?: GaussianSplatLoadOptions,
): Promise<GaussianSplatAsset> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./gaussianSplatParseWorker.ts', import.meta.url), {
        type: 'module',
        name: `gaussian-splat-parser-${file.name}`,
      });
    } catch (error) {
      reject(new GaussianSplatParseWorkerUnavailableError(
        error instanceof Error ? error.message : String(error),
      ));
      return;
    }

    const finish = () => worker.terminate();
    worker.addEventListener('message', (event: MessageEvent<ParseWorkerResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        options?.onProgress?.(message.progress);
        return;
      }

      finish();
      if (message.type === 'error') {
        reject(new Error(message.message));
        return;
      }

      resolve({ ...message.asset, sourceFile: file });
    });
    worker.addEventListener('error', (event) => {
      finish();
      reject(new GaussianSplatParseWorkerUnavailableError(
        event.message || 'Gaussian splat parse worker failed to start',
      ));
    });
    worker.postMessage({
      type: 'parse',
      file,
      format,
      maxSplats: options?.maxSplats,
    });
  });
}
