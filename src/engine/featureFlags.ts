// Feature flags for engine subsystems still in development.
// Scene Graph, Dirty Tracking, Structural Sharing are always-on (no flag needed).
// Toggle at runtime via: window.__ENGINE_FLAGS__

export const flags = {
  useDecoderPool: false,  // Shared decoder pool (not wired yet)
  useFullWebCodecsPlayback: false,  // Default HTML Video; persisted toggle in settingsStore syncs on rehydrate
  disableHtmlPreviewFallback: false,  // Synced with useFullWebCodecsPlayback via settingsStore
  turboResProRes: true,
  dxvGpuDecode: true,  // DXV: BC blocks decoded by WebGPU in the decode worker (first frame checked against the CPU decode)
  mxfBrowserDecode: import.meta.env.DEV,  // Browser-local MXF demux/decode (docs/Features/MXF-Browser-Decode.md); dev-only until rollout
  useLiveSlotTrigger: true,  // Slot Grid click triggers live layers (crossfade, own clock) without an editor switch
  useWarmSlotDecks: true,  // Prepare every filled slot of the grid as a live rig for instant triggering
  use3DLayers: true,  // Shared 3D scene support
  useGaussianSplat: true,  // Gaussian Splat avatar rendering (old WebGL path)
  advancedAudio: false,  // Advanced audio workstation foundation
  timelineAudioDetailMode: false,  // Expanded timeline audio editing lanes
  inlineSpectralCanvas: false,  // Timeline-embedded spectrogram/spectral editing
  audioFocusMode: false,  // Timeline layout optimized for audio editing
  waveformPyramid: false,  // Artifact-backed multi-resolution waveform data
  audioEffectRegistry: false,  // Registry-backed audio effect descriptors
  audioMixer: false,  // Track/send/master mixer controls
  stemSeparation: false,  // Browser-side clip stem separation UI and jobs
  stemSeparationWebGPU: true,  // Prefer WebGPU for supported stem separation models
  stemSeparationClipLayers: true,  // Render completed stems as clip-local Audio Layers
  stemSeparationExperimentalModels: false,  // Show unvalidated stem model candidates
  guidedActionsRuntime: true,  // Shared guided action contracts, scheduler, and transient session store
  guidedActionsAIReplay: true,  // Visual replay for AI tool calls
  guidedActionsTutorials: true,  // Tutorial scenarios using guided actions
  guidedActionsRecorder: false,  // Future guided action authoring/recording layer
  timelineCanvasWorker: true,  // issue #228 P4: OffscreenCanvas clip renderer for eligible rows; verified by timeline canvas worker smokes.
  workerFirstRenderHost: false,  // Worker-first playback renderer primary host; remains gated until W5 and worker host mount are green.
  screenCaptureWebCodecs: false,  // Realtime crop/scale MP4 screen capture tier.
};

// Expose for runtime toggling from devtools
if (typeof window !== 'undefined') {
  (window as Window & { __ENGINE_FLAGS__?: typeof flags }).__ENGINE_FLAGS__ = flags;
}
