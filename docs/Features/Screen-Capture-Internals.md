# Screen Capture internals

For developers and agents. User docs: [Screen Capture](./Screen-Capture.md).

## Architecture

```text
CapturePanel (source preference, settings, controls)
  └─ screenCaptureService (ScreenCaptureService.ts, session state machine)
       ├─ sourceAcquisition: getDisplayMedia with a surface hint, microphone
       ├─ audioMixing: one Web Audio graph → stereo recording bus (no speakers)
       ├─ backend
       │    ├─ mediaRecorderBackend (default, compatibility tier)
       │    └─ webCodecsBackend (flag screenCaptureWebCodecs, off by default)
       ├─ recoveryPersistence: chunks or positioned runs as project artifacts
       └─ commitRecording: import into RAW and "Recordings", optional placement
```

- **Source.** The panel's **Screen**, **Window** and **Browser tab** buttons pass `monitor`, `window` or `browser` as a hint to `getDisplayMedia`; the browser's picker decides. A source needs transient user activation. The panel reports the audio track the source really supplied (`hasDisplayAudio`), not the requested constraint.
- **Compatibility tier (default).** `MediaRecorder` with the first supported MIME type of VP9, VP8, WebM, H.264/MP4, MP4. Timeslice blobs are kept only while their sequential recovery-artifact write is pending. Pause flushes the current blob and waits for pending writes before the paused state is reported.
- **WebCodecs tier.** Behind `flags.screenCaptureWebCodecs` (`src/engine/featureFlags.ts`, `false`) and only where `VideoEncoder` and `MediaStreamTrackProcessor` exist. It adds crop and output scale, H.264 video, AAC with Opus fallback, a shared pause-aware A/V clock, time-based keyframes, frame dropping under encoder pressure and fragmented MP4. Crop coordinates are mapped through the preview's letterboxing and aligned for 4:2:0. Scaling follows the timeline canvas platform decision where needed. Output is written through MediaBunny's positioned `StreamTarget`; each `{position, data}` run is persisted before backpressure is released, so a long session never holds the whole MP4 in RAM.
- **Audio.** Display/tab audio and the selected microphone are mixed once through a Web Audio graph: separate gain and analyser routes feed a stereo bus without a speaker destination. The compatibility tier records the resulting stream; the WebCodecs tier taps the bus through an AudioWorklet and encodes planar PCM incrementally. Pause intervals are removed from both media clocks; a 100 ms wall-clock drift guard rebases anomalous timestamps.
- **Commit.** `commitRecording.ts` imports the file into the project's RAW storage and the root `Recordings` folder (created when missing). With **Place on timeline** it places the clip above the current edit as an undoable step; undo removes the clip, not the media. A finite positive duration probed from the finished file is authoritative for the Source Monitor and placement; the recorder clock is used only when probing fails. When the clip loads, that duration also wins over a shorter initial WebM duration reported by the browser, so linked video and audio keep the full length.

## Key files

| File | Role |
|---|---|
| `src/components/panels/capture/` | Capture panel, settings, controls, preview |
| `src/services/capture/ScreenCaptureService.ts` | session lifecycle |
| `src/services/capture/sourceAcquisition.ts`, `captureLifecycle.ts`, `captureRecordingWorkflow.ts` | source, lifecycle, stop and commit flow |
| `src/engine/featureFlags.ts` | `screenCaptureWebCodecs` (`false`) |
| `src/services/capture/recording/` | backends, muxer, audio, recovery, commit |
| `src/stores/uiSettingsStore.ts` | capture settings (`capture*`) |
| `src/components/common/Toolbar.tsx` | the **REC** button |

## Contracts and invariants

- **A project is required.** Recordings are copied into project storage; without a project the panel offers **Create project**.
- **Settings** live in `uiSettingsStore` (per browser): `captureFps` 30, `captureBitratePreset` `balanced` (6 / 12 / 20 Mbps, `CAPTURE_BITRATES`), `captureScalePreset` `100`, `captureCursorEnabled` true, `captureMicrophoneEnabled` false, `captureDisplayAudioEnabled` true, `captureMuteCapturedTab` false, `captureAutoPlaceOnTimeline` false. The size estimate is `(bitrate + 192 kbit/s) / 8` bytes per second.
- **Settings lock.** Source and audio-input settings lock once a source is previewed; all settings lock while recording, paused or stopping.
- **Crop is strict.** A change of the source's dimensions stops a cropped recording instead of silently changing its geometry.
- **WebCodecs and export.** The WebCodecs tier is blocked while an export runs and suspends automatic preview-quality resets for the session.
- **Recovery.** Uncommitted sessions reappear in the panel after a reload. MediaRecorder recovery concatenates the persisted chunks in order; a truncated WebM/MP4 prefix is browser-dependent, so it is labelled best-effort. WebCodecs recovery replays positioned runs in write order, later writes overwriting earlier bytes, to rebuild a fragmented MP4 prefix; it is offered only after a completely persisted media fragment exists. Recovery is durably marked committed before placement, so a retry cannot import or place a duplicate. **Dismiss** deletes the session's artifacts.
- **Tab muting** only stops local playback of the captured tab; it is not echo cancellation.
- No runtime handle (`MediaStream`, track, `AudioContext`, encoder, Blob) enters a store, project data or a tool result.

## Tests

`src/services/capture/__tests__/`: `sessionStateMachine`, `screenCaptureService`, `sourceAcquisition`, `mediaRecorderBackend`, `captureMuxer` and `captureMuxer.streaming`, `captureAudioEncoder`, `audioMixing`, `syncClock`, `frameTransform`, `recoveryPersistence`, `recoveryReassembly`, `commitRecording` (all `*.test.ts`).

## Debugging

- `getCaptureState` through `POST /api/ai-tools` returns a runtime-safe snapshot: phase, current and peak MediaRecorder pending-write bytes, queued WebCodecs packet bytes, persisted artifact bytes, output bytes, encoder queue size and dropped frames. It contains no live handles.
- `getStats`, browser logs of the `ScreenCapture` module (`Logger.enable('ScreenCapture')`) and the recovery-ledger summaries help with long sessions and interruption tests.
- Linux: the compatibility tier is the safe default; Wayland capture goes through the desktop portal and may deliver lower frame rates.
