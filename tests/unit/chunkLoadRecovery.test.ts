import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/diagnostics/diagnosticReporter', () => ({
  reportChunkLoadRecovery: vi.fn(),
}));

const marker = 'masterselects:chunk-reload';
let reload: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  const storage = window.sessionStorage;
  storage.clear();
  reload = vi.fn();
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    sessionStorage: storage,
    location: { reload, pathname: '/editor' },
    // The logger (loaded when a worker failure is reported) keeps a flush timer.
    setInterval: globalThis.setInterval.bind(globalThis), clearInterval: globalThis.clearInterval.bind(globalThis),
  }));
  const { installChunkLoadRecovery } = await import('../../src/runtime/chunkLoadRecovery');
  installChunkLoadRecovery();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.getElementById('masterselects-chunk-recovery-notice')?.remove();
});

const notice = () => document.getElementById('masterselects-chunk-recovery-notice');

// Vite's preload helper dispatches this cancelable event, then throws the
// original error only when default was NOT prevented. Cancellation otherwise
// turns a failed import into a fulfilled promise containing undefined.
async function failedViteImport(error: Error): Promise<unknown> {
  const event = Object.assign(new Event('vite:preloadError', { cancelable: true }), {
    payload: error,
  });
  window.dispatchEvent(event);
  if (!event.defaultPrevented) throw error;
  return undefined;
}

function failLink(rel: string, href: string): void {
  const link = document.createElement('link');
  link.rel = rel;
  link.href = href;
  const event = new Event('error', { cancelable: true });
  Object.defineProperty(event, 'target', { value: link });
  window.dispatchEvent(event);
}

describe('chunk load recovery', () => {
  // Production 3.4.3, Firefox 153/154: the preload of the running entry chunk fires error, so a working
  // editor reloaded itself and then kept showing "Part of MasterSelects could not be loaded".
  it('does not treat a failed modulepreload hint as a failed chunk', () => {
    failLink('modulepreload', 'https://www.masterselects.com/assets/editor-abc.js');
    expect(reload).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
    expect(window.sessionStorage.getItem(marker)).toBeNull();
  });

  it('still recovers when the import behind such a hint really fails', async () => {
    failLink('modulepreload', 'https://www.masterselects.com/assets/editor-abc.js');
    const error = new TypeError('error loading dynamically imported module: https://www.masterselects.com/assets/editor-abc.js');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('still recovers from a failed stylesheet of our own', () => {
    failLink('stylesheet', 'https://www.masterselects.com/assets/editor-abc.css');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('retains dirty work without consuming reload recovery or swallowing the import error', async () => {
    const { preserveUnsavedProjectOnChunkFailure } = await import('../../src/runtime/chunkReloadGuard');
    let dirty = true;
    const dispose = preserveUnsavedProjectOnChunkFailure(() => dirty);
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/Export.js');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(marker)).toBeNull();
    dirty = false;
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('preserves import rejection while reload is pending or navigation is cancelled', async () => {
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/App.js');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).toHaveBeenCalledTimes(1);
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('preserves import rejection during the cross-navigation reload cooldown', async () => {
    window.sessionStorage.setItem(marker, String(Date.now()));
    const error = new SyntaxError("Unexpected token '{'");
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).not.toHaveBeenCalled();
  });

  it('still requests recovery when session storage is inaccessible', async () => {
    vi.spyOn(window.sessionStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage denied', 'SecurityError');
    });
    const error = new TypeError('Importing a module script failed.');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  // Production: React.lazy failures ("Failed to fetch dynamically imported module:
  // …/App-DsNuWLcW.js") unmounted the root without any reload.
  it('recovers lazy imports that React reports as uncaught render errors', async () => {
    const { recoverFromChunkRenderError } = await import('../../src/runtime/chunkLoadRecovery');
    expect(recoverFromChunkRenderError(new TypeError('Cannot read properties of undefined'))).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(recoverFromChunkRenderError(new TypeError('Failed to fetch dynamically imported module: /assets/App-DsNuWLcW.js'))).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('treats failed CSS preloads as chunk failures', async () => {
    const { recoverFromChunkRenderError } = await import('../../src/runtime/chunkLoadRecovery');
    expect(recoverFromChunkRenderError(new Error('Unable to preload CSS for /assets/ExportPanel-CxFn7j6S.css'))).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  // Production 3.4.4: most failures of real visitors were iPhone pages sent to the background while loading.
  it('waits until a background page is visible again, without spending the reload', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await expect(failedViteImport(new Error('Importing a module script failed.'))).rejects.toThrow();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(marker)).toBeNull();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits for the connection instead of reloading offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/renderHostPort.js');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(marker)).toBeNull();
    expect(notice()?.dataset.kind).toBe('offline');
    vi.stubGlobal('navigator', { onLine: true });
    window.dispatchEvent(new Event('online'));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(notice()).toBeNull();
  });

  it('shows a reload notice when the cooldown suppresses the automatic reload', async () => {
    window.sessionStorage.setItem(marker, String(Date.now()));
    const error = new TypeError('Importing a module script failed.');
    await expect(failedViteImport(error)).rejects.toBe(error);
    expect(reload).not.toHaveBeenCalled();
    expect(notice()?.dataset.kind).toBe('retry');
    notice()!.querySelector('button')!.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  describe('storage worker that fails before answering', () => {
    const page = (version: string, entry: string) => `<html><head><meta name="app-version" content="${version}">`
      + `<script type="module" crossorigin src="/assets/${entry}"></script></head><body></body></html>`;
    beforeEach(() => {
      document.head.innerHTML = '<meta name="app-version" content="3.2.5"><script type="module" crossorigin src="/assets/index-old.js"></script>';
    });
    afterEach(() => { document.head.innerHTML = ''; });

    async function workerFailure(served: string): Promise<void> {
      const fetchMock = vi.fn(async () => new Response(served, { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const { reportWorkerLoadFailure } = await import('../../src/runtime/workerLoadFailure');
      reportWorkerLoadFailure('Project storage worker failed (storage phase: startup; operations: open)');
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/editor', expect.objectContaining({ cache: 'no-store' })));
      await new Promise(resolve => setTimeout(resolve, 0));
    }

    const recoveryErrors = async () => {
      const { Logger } = await import('../../src/services/logger');
      await vi.waitFor(() => Promise.resolve());
      return Logger.errors().filter(entry => entry.module === 'WorkerLoadRecovery');
    };

    it('reloads the tab when a newer build was deployed', async () => {
      await workerFailure(page('3.2.6', 'index-new.js'));
      expect(reload).toHaveBeenCalledTimes(1);
      expect(await recoveryErrors()).toEqual([]);
    });

    // Production 3.4.4: "Scratch recovery could not be opened: Project storage worker failed (storage phase:
    // startup)" from a tab the browser restored from its cache after the build's files were gone. The owner of
    // the worker now only warns; whether it is a stale deploy or a real failure is decided and reported here.
    it('reports a real worker error when the same build is still deployed, without reloading', async () => {
      await workerFailure(page('3.2.5', 'index-old.js'));
      expect(reload).not.toHaveBeenCalled();
      expect((await recoveryErrors()).map(entry => entry.message)).toEqual([expect.stringContaining('no newer build is deployed')]);
    });

    it('keeps unsaved edits instead of reloading for a newer build', async () => {
      const { preserveUnsavedProjectOnChunkFailure } = await import('../../src/runtime/chunkReloadGuard');
      const dispose = preserveUnsavedProjectOnChunkFailure(() => true);
      await workerFailure(page('3.2.6', 'index-new.js'));
      expect(reload).not.toHaveBeenCalled();
      expect(notice()?.dataset.kind).toBe('unsaved');
      expect(window.sessionStorage.getItem(marker)).toBeNull();
      dispose();
    });

    it('does not loop when the reloaded tab hits a worker failure again within the cooldown', async () => {
      // Shares the session cooldown with chunk reloads: the reload that just happened set it.
      window.sessionStorage.setItem(marker, String(Date.now()));
      await workerFailure(page('3.2.6', 'index-new.js'));
      expect(reload).not.toHaveBeenCalled();
      expect(notice()?.dataset.kind).toBe('retry');
    });

    it('reloads once when several storage clients fail together', async () => {
      const fetchMock = vi.fn(async () => new Response(page('3.2.6', 'index-new.js'), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const { reportWorkerLoadFailure } = await import('../../src/runtime/workerLoadFailure');
      reportWorkerLoadFailure('Project storage worker failed (storage phase: startup; operations: open)');
      reportWorkerLoadFailure('Project storage worker failed (storage phase: startup; operations: listRecent)');
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });
});
