# Audio architecture

For developers and agents. User docs: [Audio](./Audio.md), [Volume, fades and effects](./Audio-Clips.md), [Mixer and recording](./Audio-Mixer.md), [Waveforms, spectrum and repair](./Audio-Detail.md) and [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md).

This page shows where audio state lives and how the parts fit together. The details of each part are on their own developer pages: [Audio internals](./Audio-Internals.md) (live playback, effects, loudness, stems, MIDI), [Audio processing: inside](./Audio-Processing-Internals.md) (waveforms, region editing, recording, mixdown, export) and [Audio Intelligence internals](./Audio-Intelligence-Internals.md) (voice activity, speech markers, room tone).

## Architecture

Audio is a project-wide signal system. The timeline stays the main editing surface: waveform, spectrum, region and repair work happens in the expanded audio lanes of Audio Focus. Docked panels (mixer, Properties, Node Workspace) inspect and route, but they do not replace timeline editing.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 300" role="img" aria-labelledby="audio-arch-title">
<title id="audio-arch-title">Audio state layers: source media with its analysis artifacts feeds clips, clips feed tracks, tracks feed the master bus, which goes to the speakers and to export. The Node Workspace reads the artifacts as bounded summaries.</title>
<defs><marker id="audio-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="30" width="140" height="70" rx="6" />
<text x="80" y="60" text-anchor="middle">Source media</text>
<text x="80" y="82" text-anchor="middle" class="docs-diagram-muted">file, proxy</text>
<rect class="docs-diagram-clip" x="200" y="30" width="140" height="70" rx="6" />
<text x="270" y="60" text-anchor="middle">Clip</text>
<text x="270" y="82" text-anchor="middle" class="docs-diagram-muted">audioState</text>
<rect class="docs-diagram-clip" x="390" y="30" width="140" height="70" rx="6" />
<text x="460" y="60" text-anchor="middle">Track</text>
<text x="460" y="82" text-anchor="middle" class="docs-diagram-muted">audioState</text>
<rect class="docs-diagram-clip" x="580" y="30" width="160" height="70" rx="6" />
<text x="660" y="60" text-anchor="middle">Master bus</text>
<text x="660" y="82" text-anchor="middle" class="docs-diagram-muted">masterAudioState</text>
<path d="M150 65 L196 65" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
<path d="M340 65 L386 65" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
<path d="M530 65 L576 65" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="10" y="190" width="330" height="80" rx="6" />
<text x="175" y="222" text-anchor="middle">Analysis artifacts</text>
<text x="175" y="246" text-anchor="middle" class="docs-diagram-muted">waveform, spectrum, loudness, beats, VAD …</text>
<path d="M80 100 L80 186" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
<path d="M270 100 L270 186" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#audio-arch-arrow)" />
<text x="282" y="150" class="docs-diagram-muted">processed</text>
<rect class="docs-diagram-clip" x="390" y="190" width="160" height="80" rx="6" />
<text x="470" y="222" text-anchor="middle">Node Workspace</text>
<text x="470" y="246" text-anchor="middle" class="docs-diagram-muted">Source node ports</text>
<path d="M340 230 L386 230" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
<rect class="docs-diagram-clip" x="600" y="190" width="140" height="80" rx="6" />
<text x="670" y="222" text-anchor="middle">Speakers</text>
<text x="670" y="246" text-anchor="middle" class="docs-diagram-muted">and export</text>
<path d="M660 100 L660 186" stroke="currentColor" stroke-width="1.5" marker-end="url(#audio-arch-arrow)" />
</svg>
<figcaption>Clips feed tracks, tracks feed the master bus. Analysis artifacts belong to the source, or to a clip's processed sound; the Node Workspace reads them as bounded summaries.</figcaption>
</figure>

### Where audio state lives

- **Source analysis artifacts** are project-addressable binary manifests and payloads: waveform pyramids, spectrogram tiles, loudness envelopes, beat and onset maps, frequency summaries, phase correlation, transcript timing, stem-separation results and the [Audio Intelligence](./Audio-Intelligence-Internals.md) results (voice activity, speech markers, prosody, room tone).
- **Clip `audioState`** holds the non-destructive edit stack, spectral image layers, stem-separation state, registry effect instances, refs to source and processed analysis, and the bake history.
- **Track `audioState`** holds fader, pan, mute and solo, record arm, input monitor, sends, meter mode and track effects. Live meter snapshots are runtime state, not saved.
- **`masterAudioState`** holds the master fader, limiter, target LUFS, true-peak ceiling, master effects and the export preflight and measurement state.

Types: `src/types/audio.ts`.

### Timeline surface

Audio Focus (Timeline **View** menu) enlarges the audio lanes and keeps video tracks small as context. MIDI tracks stay freely resizable there because they are musical lanes. Region selection, the gain line, the region menu, spectral selection, image-in-spectrum, silence cleanup, room-tone fill and bake are described in [Audio processing: inside](./Audio-Processing-Internals.md#timeline-audio-editing).

- **Waveforms.** Detailed Audio draws the source waveform pyramid saved at import, one lane per channel; edits that the source buckets can express redraw from it at once, everything else waits for the processed render. Decoding, pyramids and processed waveforms: [Waveforms](./Audio-Processing-Internals.md#waveforms).
- **Spectral Audio** renders real spectrogram tile artifacts inline. The canvas covers only the visible clip window with an adaptive pixel budget and precomputed frame and frequency lookups, so deep zoom stretches a bounded canvas.
- **Zoom.** Waveform canvases redraw on cancellable animation frames; a newer zoom or scroll cancels a stale draw. The zoom cap is 10,000 px per second (`MAX_ZOOM` in `src/stores/timeline/constants.ts`), with 10 ms and 20 ms ruler steps.
- **Volume curve.** Fades and volume automation draw as an overlay curve on audio clips, read from enabled legacy or registry `audio-volume` keyframes; it is separate from the analysis artifacts.
- **Retries.** When background generation of a visible clip's processed waveform, spectrogram or voice activity ends without its artifact (the project folder can no longer be written, for example), the next attempt for the same clip audio waits 15 s, then 30 s, 1, 2, 4 and at most 10 minutes (`timelineAudioArtifactGenerationWarmup.ts`). Editing the clip's audio starts a new attempt at once.
- **Track headers** carry an embedded mixer strip: Peak/RMS meter (left and right bars when the runtime snapshot has channel data), phase-correlation marker, fader with dB readout, center-out pan with readout and the routing buttons, in density classes down to a compact fallback for short tracks.
- **Region commands.** Split and Cut of a region are `splitAudioRegionOfClip` and `cutAudioRegionOfClip` in `src/components/timeline/utils/audioRegionClipCommands.ts`. They return a reason when they cannot run, so the timeline menu and the [phone editor](./Phone-Editor.md#landscape-editors)'s Sound range sheet share one path.
- **Linked sound keeps its own length.** After silence removal or a bake, the sound of a video clip keeps its shorter duration on load and on Undo/Redo; loading still makes linked sound follow its video's speed (`linkedAudioOwnsItsDuration`).
- **Piano roll.** Every note drag (move, length, draw) is one undo step; touch pointers edit like the mouse. An `embedded` mode keeps it inside a host container, leaves the host's shortcuts alone and shows touch buttons; the phone editor uses it.

### Edit stack tools

The tools of the clip's **Audio Edits** tab write operations into the clip's edit stack; the user side is [Waveforms, spectrum and repair](./Audio-Detail.md#clean-up).

- **Repair suggestions** are cached, rule-based findings from loudness, frequency and phase analysis. Applying one adds a whole-clip `repair` or mono-sum operation with its evidence metadata.
- **Silence Cleanup** adds compacting `delete-silence` operations, shortens the clip and can ripple later clips on the same track.
- **Room Tone Fill** loops detected quiet source ranges into the selected region, with deterministic low-level noise when no usable tone exists.
- **Transient Cleanup** adds `repair` operations with `repairType: transient-soften` for short high-crest peaks.
- **Spectral selection.** A rectangle drag is the precise selection; Shift or Alt drags a soft brush whose radius and shape are stored on the operation. `spectral-resynthesis` edits magnitudes in a phase-preserving STFT and overlap-add, `spectral-mask` uses the cheaper band-gain filter. Replace-mode image layers drive bin magnitudes from image luminance, sampled bilinearly, with phase-continuous synthesis in silent bins.

### Mixer surface

The docked **Audio Mixer** panel is a bus and routing workspace inside the dock. It is part of the **Audio** layout and loads lazily: the panel, its wooden-skin CSS and its WebP textures load only when the mixer renders (`audioMixerPanelLoader.ts`).

- **Strips.** Track strips scroll sideways when they do not fit; the master strip stays pinned outside that scroller. What a strip carries and how live playback is routed: [Live Playback](./Audio-Internals.md#live-playback).
- **Inserts.** Clicking a track or master insert opens its effect stack in a floating window (`MixerFxWindow.tsx`), so effect controls take no strip height.
- **Faders.** With a mouse or pen a fader moves only when its cap is dragged; a finger can land anywhere and drags relative to the current value. The grab offset is kept without a snap, readouts follow the drag live, and the store commits at the end of the drag (`useMixerFaderDraft.ts`). A slim separator above the fader area resizes it for all strips, takes keyboard nudges and resets on double-click.
- **Meters.** Tap points and the fixed dB scale: [Live Playback](./Audio-Internals.md#live-playback). The bars move with 300 ms attack and 1 s decay (`src/components/timeline/components/AudioLevelMeter.tsx`), stopped playback keeps metering routed tails until they decay, and meters subscribe per strip, so a level update does not re-render the panel.
- **Gain reduction.** Compressor, de-esser, limiter, noise gate and expander publish gain-reduction snapshots into the same runtime meter state as Peak/RMS and phase correlation. Their transfer-curve views show these live `GR` values by effect id, and the master shows the strongest reduction per effect id.
- **Preflight history.** A measured export preflight keeps a bounded LUFS, true-peak and RMS history on the master bus, so recent measurements stay visible after a later static check.
- **Label colours** are shared with the timeline layers and can be set from either context menu; without one a strip stays grey.
- **Wooden skin.** **Edit → Settings... → Appearance → Studio Surfaces → Wooden audio mixer theme** (default off, `audioMixerWoodThemeEnabled`) draws the mixer as a wooden desk with brass and leather details. At very small panel heights it switches to a compact layout. The skin is presentation only; turning off the audio-layer eye in the timeline removes the timeline colour indicators without changing labels or strips.
- **Nested compositions.** After a project or composition loads, data-only nested composition clips start a delayed background mixdown warmup that fills their buffer and waveform cache without creating playback elements (`src/services/timeline/compositionAudioMixdownWarmup.ts`). Mixdown itself: [Composition Mixdown](./Audio-Processing-Internals.md#composition-mixdown).
- **Layout switch.** Switching between the **Video** and **Audio** layouts animates Timeline, Preview and Media live (an idle snapshot, measure and Web Animations warmup after the first render) instead of cloning their contents, so heavy Board views do not block the switch.
- **Recording** from the mixer uses the same `AudioRecordingService` as the timeline toolbar: [Recording](./Audio-Processing-Internals.md#recording).

### Node Workspace audio ports

For an audio-capable clip, the `Source` node exposes the analysis next to the media ports and audio effect lanes, with status badges and progress on the card. Ports carry artifact refs and bounded summaries, never full-length buffers (`clipGraphProjectionAudio.ts`).

| Port | Signal type | Artifact |
|---|---|---|
| waveform, loudness, phase correlation | `curve` | waveform pyramid, loudness envelope, phase correlation |
| spectrum | `texture` | spectrogram tiles |
| frequency bands, frequency summary | `table` | frequency summary |
| beats, onsets | `event` | beat grid, onset map |
| transcript timing | `text` | transcript timing |
| audio metadata | `metadata` | – |

- An output port can seed an AI or custom node from the inspector. The node inherits the signal type, connects as an analysis sidechain and stays out of the clip's main output chain unless wired in. On a visual graph owner the action creates a renderable texture AI Node in the visual chain with the audio port as a named sidechain.
- Linked video and audio clips share one graph: selecting either side opens the visual clip's graph, and the linked audio clip feeds the Source node's audio and analysis ports. Older audio-side graph edits are projected onto the visual owner; existing visual edits win.
- At render time the AI node runtime receives the same analysis, metadata and routing context (`context.audio`, `signals.frequencyBands`, `signals.audioMetadata`, `signals.connectedInputs`), so audio-reactive nodes read frequency tables without raw buffers.
- **Generate** and **Refresh** on an analysis port start the artifact job; Refresh regenerates even when a matching ref exists.

## Key files

| Area | File |
|---|---|
| Audio types | `src/types/audio.ts` |
| Mixer panel and strips | `src/components/panels/audio-mixer/` |
| Timeline lanes, header strips | `src/components/timeline/TimelineTrack.tsx`, `src/components/timeline/TimelineHeader.tsx`, `src/components/timeline/TimelineClipCanvas.tsx` |
| Spectrogram canvas | `src/components/timeline/utils/spectrogramCanvas.ts` |
| Artifact warmups | `src/services/timeline/timeline*Warmup.ts` |
| Processed analysis | `src/services/audio/ClipAudioAnalysisOrchestrator.ts`, `src/services/audio/processedWaveformEligibility.ts` |
| Analysis identity | `src/services/audio/audioAnalysisIdentity.ts` |
| Clip render (preview, bake, export) | `src/services/audio/ClipAudioRenderService.ts` |
| Edit previews | `src/services/audio/AudioEditPreviewService.ts` |
| Recording | `src/services/audio/AudioRecordingService.ts` |
| Effect registry | `src/engine/audio/AudioEffectRegistry.ts` |
| Export | `src/engine/audio/AudioExportPipeline.ts` |
| Node audio ports | `src/services/nodeGraph/clipGraphProjectionAudio.ts`, `src/services/nodeGraph/aiNodeRuntimeAudio*.ts` |

## Contracts and invariants

- **The source file never changes.** Edits, spectral layers and effects are stored on the clip; bake writes a new file and keeps the old one.
- **One render path.** Preview, scrub, processed analysis, bake and export run region edits, repairs and registry effects through the same clip render (`ClipAudioRenderService`), so what the waveform shows is what the export hears. Edit-stack auditions render bounded windows with bake settings and mutate nothing.
- **Volume is not signal shaping.** Static and automated volume changes are display and output gain. They keep source artifacts, processed refs and the processed-analysis identity (`audioAnalysisIdentity.ts`; also [Audio internals](./Audio-Internals.md#audio-effects)). Volume-safe: legacy and registry `audio-volume` params, `audio-volume` keyframes, track and master faders.
- **Signal shaping invalidates processed refs:** normalize, EQ, pan, filters, hum notch, de-click, noise reduction, spectral gate, compressor, limiter, noise gate, expander, delay, reverb, de-esser, saturation and the utility channel processors; also speed, reverse, mute, source revision, edit-stack and spectral-layer changes.
- **Default-audible effects.** Normalize, hum notch, de-click, polarity invert, mono sum, channel swap and stereo split invalidate processed analysis as soon as they are added, even at default values (`defaultAudible` in `AudioEffectRegistry.ts`).
- **Same params everywhere.** A dynamics view shows the registry params that live, offline and export processing read; pan uses the same −1..1 value in all three.
- **Bounded node data.** Node ports and AI context get artifact refs and summaries, never raw full-length buffers.
- **Silent failure is reported.** A processed waveform that cannot be derived because the saved source waveform can no longer be read logs `ClipProcessedWaveformAnalysis`; a generation attempt without result logs `TimelineAudioArtifactWarmup`.
- **Runtime handles stay out of saved state.** Meter snapshots, transient gain previews and analysis-job payloads are never written to the project.

## Tests

Targeted files (`npx vitest run <files>`):

| Area | Tests |
|---|---|
| Analysis identity, volume-safe edits | `tests/unit/audio/audioAnalysisIdentity.test.ts` |
| Effect registry, utility and repair processors | `tests/unit/audioEffectRegistry.test.ts`, `tests/unit/audio/audioEffectRendererRegistry.test.ts` |
| Clip render, edit-stack preview | `tests/unit/audio/clipAudioRenderService.test.ts`, `tests/unit/audio/audioEditPreviewService.test.ts` |
| Retry backoff | `tests/unit/timelineAudioArtifactGenerationWarmup.test.ts` |
| Spectrogram planning and canvas | `tests/unit/spectrogramRenderPlan.test.ts`, `tests/unit/timelineSpectrogramCanvas.test.ts` |
| Spectral selection | `tests/unit/timelineSpectralSelection.test.ts`, `tests/unit/spectralRegionOverlays.test.ts` |
| Volume curve | `tests/unit/audioAutomationCurve.test.ts` |
| Header strip, meters | `tests/unit/TimelineHeaderAudioStrip.test.tsx`, `tests/unit/AudioLevelMeter.test.tsx`, `tests/unit/MixerMeterScale.test.tsx`, `tests/unit/audio/runtimeAudioMeterBus.test.ts` |
| Dynamics views | `tests/unit/audioDynamicsView.test.ts` |
| Mixer lazy load, faders, wooden skin | `tests/unit/audioMixerLazyLoad.test.tsx`, `tests/unit/audioMixerFaderDraft.test.tsx`, `tests/unit/audioMixerWoodThemeSettings.test.ts` |
| Region menu and range | `tests/unit/audioRegionContextMenu.test.ts`, `tests/unit/audioRegionEditRange.test.ts` |
| Linked sound duration | `tests/unit/linkedAudioOwnDuration.test.ts` |
| Recording | `tests/unit/audio/audioRecordingService.test.ts` |
| Export preflight | `tests/unit/audio/audioExportPreflight.test.ts` |

The Playwright fault journey `tests/playwright/persistence/project-folder-loss.spec.ts` covers the retry backoff when the project folder disappears.

## Debugging

- **Lane badges.** `SRC`: the lane shows source or legacy data while edits, effects, speed or spectral layers need processed analysis. `PEND`, `MISS`, `ERR`: the processed artifact is loading, missing or failed. `CLIP` and `SIL` come from the visible waveform pyramid; clipping is only reported from real artifact peaks, normalized legacy thumbnails are used only for digital silence.
- **Feature flags.** The audio entries in `src/engine/featureFlags.ts` (`advancedAudio`, `audioMixer`, `audioFocusMode`, `timelineAudioDetailMode`, `inlineSpectralCanvas`, `waveformPyramid`, `audioEffectRegistry`, `stemSeparation`, all `false`) are read nowhere and gate nothing; everything on this page is on. Only `stemSeparationWebGPU` (true) is read, by the stem worker.
- **Logs.** `Logger.enable('TimelineAudioArtifactWarmup,ClipProcessedWaveformAnalysis,TimelineWaveformPyramid')` shows background generation, retries and failed derivations.
- **Runtime meters** come from `runtimeAudioMeterBus` (`src/services/audio/runtimeAudioMeterBus.ts`); routing of live playback: [Live Playback](./Audio-Internals.md#live-playback).
