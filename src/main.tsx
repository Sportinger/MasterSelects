// Must stay the first import: installs console/error capture and the server
// reporter before any other module evaluates.
import './bootDiagnostics'
import './runtime/arrayCopySorting'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/themes/resolve.css'
import './styles/base.css'
import RootApp from './RootApp.tsx'
import { AppErrorBoundary } from './components/common/AppErrorScreen'
import { preloadEditorRuntime, preloadPhoneRuntime } from './editorEntryLoader'
import {
  canonicalEntryPath,
  ensureDirectEntryReturnsToLanding,
  resolveEntryExperience,
} from './routing/entryExperience'
import { readPhoneEntryEnvironment, resolvePhoneEntryRedirect } from './routing/phoneEntry'
import { installChunkLoadRecovery, recoverFromChunkRenderError } from './runtime/chunkLoadRecovery'
import { createReactRootErrorHandlers } from './services/diagnostics/diagnosticReporter'
import { configureInspectorGraphWorker } from './services/operators/inspectorGraphClient'
import { installAppInstallPromptCapture } from './services/pwa/appInstallPrompt'

configureInspectorGraphWorker(() => new Worker(new URL('./workers/inspectorGraphWorker.ts', import.meta.url), { type: 'module' }));

installChunkLoadRecovery();
// The browser's install offer fires soon after load; keep it for the install hint in folder-access dialogs.
installAppInstallPromptCapture();

document.addEventListener('pointerdown', () => {
  document.documentElement.classList.add('pointer-focus');
}, true);
// Dialogs stop Tab at window capture, before it can reach document.
window.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') document.documentElement.classList.remove('pointer-focus');
}, true);

// Phones open the phone editor unless the user chose the full editor on this device.
// React's development build records about 190 measures per edit and never drops them: hundreds of MB per hour.
if (import.meta.env.DEV) setInterval(() => performance.clearMeasures(), 10_000);

const phoneEntryRedirect = resolvePhoneEntryRedirect(window.location, readPhoneEntryEnvironment());
if (phoneEntryRedirect) {
  window.history.replaceState(window.history.state, '', phoneEntryRedirect);
}

const initialExperience = resolveEntryExperience(window.location);
const canonicalPath = canonicalEntryPath(window.location);

if (canonicalPath && window.location.pathname !== canonicalPath) {
  window.history.replaceState(
    window.history.state,
    '',
    `${canonicalPath}${window.location.search}${window.location.hash}`,
  );
}

ensureDirectEntryReturnsToLanding(window.location, window.history);

if (
  initialExperience === 'editor'
  || initialExperience === 'chat'
  || initialExperience === 'medium'
) {
  void preloadEditorRuntime();
} else if (initialExperience === 'phone') {
  // The phone skin never imports the desktop App; it boots the same editor services.
  void preloadPhoneRuntime();
}

/** Playback and audio run outside React and would keep going behind the error screen. */
function stopPlaybackAfterCrash(): void {
  void import('./services/timeline/timelineRuntimeCoordinator')
    .then(({ pauseTimelinePlaybackIfRunning }) => pauseTimelinePlaybackIfRunning())
    .catch(() => undefined)
}

/** A saved state that crashes on every open can be left by opening the project one version earlier. */
const previousProjectVersion = {
  available: () => import('./services/project/repository/lifecycle/previousVersion')
    .then(({ canOpenPreviousProjectVersion }) => canOpenPreviousProjectVersion()),
  open: () => import('./services/project/repository/lifecycle/previousVersion')
    .then(({ openPreviousProjectVersion }) => openPreviousProjectVersion()),
}

// Note: StrictMode disabled for WebGPU compatibility in development
// StrictMode causes double-mounting which breaks external texture references
const rootErrorHandlers = createReactRootErrorHandlers()
createRoot(document.getElementById('root')!, {
  ...rootErrorHandlers,
  onUncaughtError: (error, errorInfo) => {
    rootErrorHandlers.onUncaughtError(error, errorInfo)
    recoverFromChunkRenderError(error)
  },
})
  .render(
    <AppErrorBoundary onFailure={stopPlaybackAfterCrash} previousVersion={previousProjectVersion}>
      <RootApp initialExperience={initialExperience} />
    </AppErrorBoundary>,
  )
