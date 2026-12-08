let editorAppModulePromise: Promise<typeof import('./App')> | null = null;
let phoneAppModulePromise: Promise<typeof import('./components/mobileSkin/PhoneApp')> | null = null;
let editorBootModulePromise: Promise<typeof import('./editorBoot')> | null = null;
let editorBootScheduled = false;

export function loadEditorAppModule(): Promise<typeof import('./App')> {
  editorAppModulePromise ??= import('./App');
  return editorAppModulePromise;
}

export function loadPhoneAppModule(): Promise<typeof import('./components/mobileSkin/PhoneApp')> {
  phoneAppModulePromise ??= import('./components/mobileSkin/PhoneApp');
  return phoneAppModulePromise;
}

// Both entry shells (desktop App and the /m phone skin) share one once-only editorBoot.
function scheduleEditorBoot(entryModule: Promise<unknown>): void {
  if (editorBootScheduled) return;
  editorBootScheduled = true;

  void entryModule
    .then(() => {
      const hasDocument = typeof document !== 'undefined';

      function startBoot(): void {
        if (hasDocument) document.removeEventListener('visibilitychange', startBootWhenHidden);
        if (editorBootModulePromise) return;
        editorBootModulePromise = import('./editorBoot');
        void editorBootModulePromise.catch((error) => {
          console.error('[EditorBoot] Failed to initialize editor services.', error);
        });
      }

      function startBootWhenHidden(): void {
        if (document.visibilityState === 'hidden') startBoot();
      }

      // The editor shell is usable before these global side effects finish.
      // Give React one frame to paint before parsing the AI bridge/tool graph.
      // A hidden tab gets no animation frame until it is shown. Waiting there
      // would leave it without its services and without a dev bridge session
      // (a tab reloaded in the background, or opened by an agent), and there
      // is no paint to wait for, so it boots at once.
      const canWaitForFrame = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function';
      if (!canWaitForFrame || (hasDocument && document.visibilityState === 'hidden')) {
        startBoot();
        return;
      }
      window.requestAnimationFrame(startBoot);
      if (hasDocument) document.addEventListener('visibilitychange', startBootWhenHidden);
    })
    .catch(() => undefined);
}

export function preloadEditorRuntime(): Promise<typeof import('./App')> {
  const editorAppModule = loadEditorAppModule();
  scheduleEditorBoot(editorAppModule);
  return editorAppModule;
}

export function preloadPhoneRuntime(): Promise<typeof import('./components/mobileSkin/PhoneApp')> {
  const phoneAppModule = loadPhoneAppModule();
  scheduleEditorBoot(phoneAppModule);
  return phoneAppModule;
}
