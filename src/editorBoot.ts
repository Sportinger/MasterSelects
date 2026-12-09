import { setClipStemSeparationRunner, useTimelineStore } from './stores/timeline';
import { AI_TOOLS, executeAITool, getQuickTimelineSummary } from './services/aiTools';
import { NativeHelperClient } from './services/nativeHelper/NativeHelperClient';
import { useSettingsStore } from './stores/settingsStore';
import { getStemSeparationService } from './services/audio/stemSeparation';
import { startEditorAgentTimelinePersistence } from './services/agentTimeline/runtime/persistence/editorPersistenceBootstrap';
import { ensureMetronomeScheduler } from './services/audio/metronomeScheduler';
import { pruneExportSpills } from './engine/export/exportDiskSpill';
import { installDiagnosticKnownNames } from './services/diagnostics/diagnosticKnownNames';
import { startAgentAccess } from './services/aiTools/agentAccess/pageAgentApi';

// Runtime diagnostics and the error reporter are installed by
// `src/bootDiagnostics.ts` (first import of main.tsx), before this chunk loads.
startEditorAgentTimelinePersistence();
// Error reports replace the project's own names exactly; the pattern rules cover what the stores do not know.
installDiagnosticKnownNames();

function warmNativeHelper(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const {
    turboModeEnabled,
    nativeHelperPort,
    setNativeHelperConnected,
  } = useSettingsStore.getState();

  if (!turboModeEnabled) {
    return;
  }

  NativeHelperClient.configure({ port: nativeHelperPort });
  NativeHelperClient.onStatusChange((status) => {
    setNativeHelperConnected(status === 'connected');
  });

  void NativeHelperClient.connect()
    .then((connected) => setNativeHelperConnected(connected))
    .catch(() => setNativeHelperConnected(false));
}

warmNativeHelper();

setClipStemSeparationRunner((request) => getStemSeparationService().separateClip(request));

// The metronome subscribes to the transport globally; this just guarantees the
// one-time init. It lives here rather than in a timeline hook because it is an
// app-wide audio service, not part of layer sync (#299).
ensureMetronomeScheduler();

// Expose AI tools API for browser console, Claude skills, and external agents
// Only available in development mode to prevent production exposure
if (import.meta.env.DEV) {
  (window as Window & {
    aiTools?: {
      execute: (tool: string, args: Record<string, unknown>) => ReturnType<typeof executeAITool>;
      list: () => typeof AI_TOOLS;
      status: typeof getQuickTimelineSummary;
    };
  }).aiTools = {
    execute: (tool: string, args: Record<string, unknown>) => executeAITool(tool, args, 'console'),
    list: () => AI_TOOLS,
    status: getQuickTimelineSummary,
  };
  void import('./dev/compositionGraphBaseline').then(({ registerCompositionGraphBaselineHook }) => registerCompositionGraphBaselineHook());

  // The HTTP/MCP bridge is a local development interface. External agents
  // bring their own model and harness; production builds do not expose it.
  void import('./services/aiTools/bridge');
}

// Agent access: `window.masterselects.agent` exists in every build, but only while the user has switched it
// on in Preferences (off by default). It runs the same tools under the caller `agentAccess`.
startAgentAccess();

// A finished long export stays on disk until its download is done; free that space some time after start.
window.setTimeout(() => { void pruneExportSpills(); }, 30_000);

// Expose store for debugging
if (import.meta.env.DEV) {
  (window as unknown as { store: typeof useTimelineStore }).store = useTimelineStore;
}
