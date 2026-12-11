[Back to Audio](./Audio.md)

# Audio internals

For developers and agents. User docs: [Audio](./Audio.md), [Volume, fades and effects](./Audio-Clips.md), [Mixer and recording](./Audio-Mixer.md), [Waveforms, spectrum and repair](./Audio-Detail.md) and [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md). Architecture: [Audio architecture](./Audio-Workstation.md). Waveforms, timeline editing, recording, mixdown and export: [Audio processing: inside](./Audio-Processing-Internals.md).

## Two paths

Audio is split into two paths: live playback sync while you edit, and offline audio processing for export.

## Audio effects inspector

The Audio side of Properties > Effects reuses the video effect card styling:
bordered cards, matching headers, disclosure arrows, blue bypass icons and red
remove buttons. Inner controls reuse the Transform inspector's aligned rows,
handle-only sliders, editable numbers, resets, dropdowns, and supported keyframes.
The video effect catalog and its image previews remain unchanged.

Audio **+ Add Effect** offers searchable, categorized text-only tiles. Each tile
is one add button, without a graph or a separate footer button. Added effects have
bypass, removal, and ordering via drag, Up/Down keys, or the grip's ordering menu.
The same audio stack supplies clip, track, and master effects; clip parameters
retain keyframes and grouped drag undo. EQ retains its functional graph/analyzer.

Built-in Volume and Speed Settings also have bypass switches and ordering grips.
Their order is a persisted inspector layout preference, not DSP processing order.
Bypass preserves stored values and keyframes; speed bypass plays at normal speed
and applies to offline audio rendering as well. Volume keyframes can be added
before the first volume edit. Linked speed remains read-only until Follow Video
is disabled. Built-in controls cannot be removed.

Fade handles on a clip write keyframes on the Volume level (audio) or Opacity
(video) that run from silence to the level that is set, not to 0 dB or 1
(`fadeKeyframePlan.ts`); the phone Volume sheet writes the same shape. While a
property's keyframes are nothing but fades (silent edges around one flat level,
`fadeCurveShape.ts`) and the playhead stands on the plateau, changing the level
moves the fade plateau and the static value together instead of adding a keyframe
at the playhead; on a fade slope the value is keyed there as before. Drawn
automation that merely starts or ends silent is never taken for a fade. Fades
written before this kept their 0 dB peak; touching either fade or the level brings
both plateaus to the stored static level (which may be lower than the old peak, so
the clip can get quieter or dimmer). Projects are not rewritten on load, so they
play as they were mixed until edited.
Pointer activation avoids stuck focus rings; keyboard navigation retains visible focus.

## Audio Math Graph

In a clip's **Audio FX Stack**, add **Audio Math** and choose **Open Nodes**.
The default graph is Audio Input → Multiply → Audio Output, with a local Value of
1. Changing it to 0.5 multiplies the actual samples by 0.5; this is sample processing,
not an audio-analysis value controlling a visual effect.

The inspector's Add node menu offers shared Add, Subtract, Multiply, Divide, Min,
Max, Clamp, Abs, Sin, Cos, Floor, Fract and Mix families. Compatible connections
automatically choose scalar/audio variants, including Audio × Number and
Audio × Audio. Audio branches originate from the clip's one input stream.
Constants broadcast without merging channels. Video/audio pairs share one canvas,
while mutations, locking and undo remain attached to the owning audio clip.

Graphs are data-only, saved in the native audio effect's `operatorGraph` parameter.
They support local values, manual groups, bypass and up to 64 nodes. Incomplete
wiring pauses processing as pass-through until repaired. Nonfinite output samples
become silence; finite values outside ±1 are not automatically clipped. Graphs do
not yet supply sample-accurate parameter automation, feedback/delay, FFT operations,
additional track inputs or shared compound definitions. Image/geometry signals
still require an explicit compatible execution boundary.

Playback, scrub and offline/export invoke the same sample kernel. Plans are cached
after validation; graph parsing and topology traversal do not run per sample. Live
playback/scrub currently use the existing 1024-frame stereo ScriptProcessor route;
this is not an AudioWorklet or a claim of arbitrary-channel live routing. Offline
processing preserves the source sample rate, channel count and length.

## Sources and tracks

- Video imports can create linked audio clips when audio is detected.
- Audio-only files are added as audio clips on audio tracks.
- ElevenLabs speech generated from FlashBoard imports as normal project-local audio under `AI Gen / Audio`.
- Default timeline tracks include two video tracks and one audio track.
- Live playback uses HTMLMediaElement timing plus drift correction, not a separate audio master clock.

## Live Playback

The main runtime path is `LayerBuilderService` -> `AudioTrackSyncManager` -> `AudioSyncHandler`.
`useLayerSync` retains a legacy direct audio sync path for paused-layer updates; its
absolute-speed handling is not used as the primary playback path.

- Playback rate follows clip speed, clamped to the browser-safe range of 0.25x to 4x.
- Clip speed/reverse follows the shared source-time contract: Reverse mirrors the trimmed source, so negative speed plus Reverse plays forward. Constant forward live rates from 0.25x to 4x use that contract for seeking. Backward clips, speed automation (including direction changes), and rates outside that range prepare PCM through the same `ClipAudioRenderService` used by export. Once ready, preview plays at unity rate with buffer offset equal to clip-local time through the existing track/master Web Audio route; clip effects are already baked and are not applied twice. Preparation is silent, with a runtime `data-audio-preview-muted-reason` flag; original forward audio never leaks through. Global reverse/fast-forward transport remains muted.
- The revision-keyed preview cache includes source/media revisions, trim, duration, signed speed, Reverse, pitch policy, keyframes, audio edits/effects, spectral/stem data, and nested-content revision. It prepares one clip at a time and retains at most 8 clips, 300 seconds, and 128 MiB of PCM. Edits cancel obsolete work and discard stale results. Oversized clips or unreadable sources stay silent with a reason; no partial or stale render is played. A range-readable source avoids full-media decoding for short cuts.
- Export, mixdown, processed analysis, and prepared preview render signed curves and keyframe holds consistently. Frozen/clamped source time renders silence. Constant speeds and curves that stay in one nonzero direction retain Keep Pitch; curves with direction changes or zero-speed keys use exact varispeed resampling (Keep Pitch is unavailable across turns/freezes). Reverse reads the last included sample of the half-open trim range first. Nested export bounds come from the shared source-window contract, retaining the high source endpoint for reverse and conservative bounds for speed curves, including partial export ranges.
- `preservesPitch` is applied from the clip setting, defaulting to on.
- Scrubbing is snippet-based and throttled; it is not continuous time-stretched scrub audio.
- Current drift is corrected when the element gets too far from the expected time.
- Audio decoding consumes freshly owned bytes from file/fetch reads directly. Warming several long WAV files creates no extra complete encoded-audio copy on the UI thread.
- Same-source sequential audio clips can hand off to the previous element, and upcoming clips may be pre-buffered before they hit the playhead.
- Nested composition mixdown audio and proxy audio are synced through the same runtime path.
- Audio-only nested compositions remain part of the mixdown even without a linked video half. Linked video/audio pairs contribute once; nested clips use the shared clip renderer for trim, reverse, speed, automation, and audio processing.
- Nested audio refreshes when source timing, speed, reverse, pitch preservation, effects, keyframes, track mute/solo, or child composition content changes. Audio-only instances participate in refresh, and superseded refresh or mixdown results cannot overwrite the current request.
- An audio clip that reaches its clamped source end is paused and removed from timing-source eligibility instead of being restarted. This prevents an overextended or retrimmed clip from stalling the timeline or repeating its final second.
- Audio status is tracked as `playing`, `drift`, `silent`, or `error` for performance stats.
- Timeline track headers and the master bus show runtime Peak/RMS meters plus stereo phase-correlation metadata when routed stereo samples are available. Timeline audio-layer meters and the docked Audio Mixer render stereo snapshots as fixed-scale left/right bars, so the color bands stay tied to the dB scale instead of being rescaled with the active fill. Active meter fills render as segmented LED cells and smooth movement with a 300ms attack and 1s decay. Meter snapshots are collected from the live Web Audio route or the varispeed scrub graph, aggregated in `runtimeAudioMeters`, and are never serialized into project files.
- Settings -> Audio exposes browser input/output devices, latency mode, device API support, output-routing support, current AudioContext state, sample rate, latency, and active route count. Output routing uses browser `AudioContext.setSinkId` when available and falls back to routed media-element `setSinkId`; unsupported browsers stay on the system default output.
- Audio track headers expose Aux send controls inline with track volume, pan, mute/solo, meters, and FX. Full-height and compact audio headers reserve a wide bottom pan rail from the fader area to the right edge while keeping the button block above it; compact headers keep the meter but drop the inline volume fader. Sends can be added, bypassed, routed to a target bus id, switched pre/post fader, and removed without leaving the timeline.
- The docked `Audio Mixer` view is available from the main View menu. It mirrors the same timeline-native track and master state with full-height vertical strips for mute/solo, record-arm, input monitor, faders, center-out bipolar pan controls, meters, sends, track FX, master FX, limiter, and export preflight. Mixer fader scales use the same `-60..+18 dB` range as the fader value and align `0 dB` with the actual fader position. Track strips scroll horizontally when needed while the master strip remains pinned, and clicking an insert opens the FX stack in a floating mixer window. Mixer strip colors are the same persisted track label colors shown on timeline layers; unset tracks stay in the colorless gray state and can be assigned from either right-click menu. Disabling the advanced audio-layer eye hides those colors and uses neutral gray audio rows in the timeline without clearing the labels or changing the mixer. Mixer strip focus and timeline audio-layer selection are synchronized, so selecting either surface highlights the matching strip/lane, smoothly reveals off-screen timeline audio layers, and opens the same track or master Properties target.
- Live playback folds enabled Aux sends into the same master-return gain model used by export: post-fader sends follow track volume, pre-fader sends bypass it, disabled sends are ignored.
- Audio track headers expose `R` record-arm and `I` input-monitor toggles. The timeline toolbar record button starts from the current playhead for armed audio tracks.

## Stem Separation

- Stem generation runs as a background job and publishes generated WAV stems into the project media library when the project/media write path succeeds instead of storing heavy stem payloads on timeline clips. If that publish step cannot complete, the stem result can still remain as artifact-backed project state until it is regenerated or relinked.
- Clips with completed linked stems show a bottom-left `S` badge. Opening it prewarms the source and stem audio files, then shows compact source/stem buttons with pictogram icons.
- Selecting Source, Vocals, Drums, Bass, or another stem switches the clip's media source while preserving trim, timing, effects, and audio edit state.
- Stem source switching is live during playback. The audio sync manager drops stale clip proxy/handoff elements when the active `mediaFileId` changes, so the audible source follows the selected button without stopping playback.
- Project reload relinks completed stem choices from `MediaFile.stemInfo` or the legacy `Stems/<source>/<source> - <Stem>.wav` folder layout.

## Music To MIDI

- Timeline audio clips and video clips with audible audio expose **Music to MIDI...** beside stem separation in the clip context menu.
- The local MuScriptor provider renders the processed audible clip range through `ClipAudioAnalysisOrchestrator`, so it respects the editor's selected audio source and signal-shaping state instead of transcribing an unrelated raw container track.
- The Native Helper runs the pinned PyTorch model locally and streams note/progress events back to the browser. No source audio is uploaded to a cloud inference service.
- Recognized instruments become General MIDI tracks; all resulting tracks and clips are inserted atomically as one undoable edit.
- This is note transcription, not audio separation. MuScriptor does not create new WAV stems and currently assigns a stable default velocity because the model emits no performed velocity.

See [MuScriptor Music-to-MIDI](./MuScriptor.md) for model setup, licensing, provider architecture, and limitations.

## Simple Synth Sound Effects

- The Simple Synth (MIDI tracks) offers a seeded **Noise** waveform next to the oscillator shapes; the same noise plays live and in export, starting at a pitch-dependent offset.
- **Pitch Env** (semitones at note start) and **Pitch Dec** (seconds back to the note pitch) add kicks, zaps and risers; negative amounts rise into the note.
- The filter has a **Type**: lowpass, highpass or bandpass; the filter envelope, keytrack and cutoff automation apply to each.
- SFX presets (Whoosh, Hit, Punch, Click, Glass, Zap) are one-shots for animation sound; short notes trigger them and the note pitch moves filters and sweeps.
- A track's instrument is always one complete kind. `setTrackMidiInstrument` with only Simple Synth fields (`waveform`, `adsr`, `filter`, …) turns a Wavetable (GM) track into a Simple Synth, and only GM fields (`program`, `isDrum`) do the reverse; fields the resulting kind does not have are left out and named in a log warning.

## Audio Effects

Audio clip controls live in the Properties panel under `CLIP Effects`; clip
edit-stack operations live under `CLIP Audio Edits`. `CLIP Analysis` holds the
transcript controls in its settings and presents the linked transcript as
word-synchronized scene blobs in the shared analysis workspace. Visual channels are marked unavailable rather than synthesized.
Linked video/audio companions resolve one transcript source, so selecting
either side reads the same words. The Analysis workspace remains useful with
audio only: its scene list, text search, active-word sync, speaker state, and
click-to-seek use source time without requiring video frames. Provider,
language, continuation, clear, and search controls are in the Analysis
settings. Selecting Scope/Profile in `CLIP Analysis` is a read-only
estimate for audio.
Selecting
an audio track/layer switches the
same panel to `TRACK Controls`, `TRACK Effects`, and `TRACK Sends`; selecting
the master bus switches the same panel to `MASTER Controls` and `MASTER Effects`.
For audio clips, `CLIP Effects` renders the `VolumeTab`.

- Volume is stored as the `audio-volume` effect and displayed in dB. Its slider spans silence (-60 dB) to +18 dB; numeric entry allows up to +64 dB. Reset restores 0 dB (unity gain).
- **Mute** in the Volume card silences the clip in playback and export but keeps its level (`clip.audioState.muted`, set with the timeline action `setClipAudioMuted`; the phone editor's Volume sheet uses the same flag). Clips on locked tracks are refused with a log.
- EQ is stored as the canonical `audio-eq` effect. It supports 10-band parameters and a flexible schema for 3-band, 10-band graphic, parametric, mastering, match, or custom band layouts up to 24 bands.
- `AudioEffectRegistry` is the source of truth for audio effect descriptors, defaults, automation metadata, and render support.
- The searchable audio effect picker uses bold, uppercase poster-style tiles. Each word fills the tile width, with shorter words taking more height; multiword names stack without truncation as the panel resizes. Full effect names remain available to screen readers and in hover titles.
- Registered professional effects include pan, normalize, parametric EQ, high-pass filter, low-pass filter, hum notch, de-click, noise reduction, spectral gate, compressor, de-esser, limiter, noise gate, expander, delay, reverb, saturation, polarity invert, mono sum, channel swap, and stereo split in addition to volume and 10-band EQ.
- Offline rendering applies registry-backed effect instances through `AudioEffectRenderer`; Web Audio nodes cover gain, pan, static EQ-compatible paths, parametric EQ, filters, hum notch, compressor, and split-band de-essing, while deterministic sample-domain processors cover flexible EQ dynamic bands, STFT Spectral Dynamics, peak/RMS/LUFS normalize, de-click, broadband noise reduction, spectral gate, limiter, noise gate, expander, delay, reverb, saturation, polarity invert, mono sum, channel swap, and stereo split. Clip processed analysis and export use this same renderer through `ClipAudioRenderService`.
- The flexible EQ UI renders a FabFilter-style graph with log-frequency grid, analyzer traces, colored band response fills, summed response curve, draggable handles, a searchable preset browser with tags/favorites/user presets, local A/B slots, curve/band clipboard, Sketch, Spectrum Grab, EQ Match snapshot controls, Band Solo live audition, dynamic EQ controls, and Spectral Dynamics controls per selected band. Frequency, gain, Q, slope, dynamic EQ numeric controls, and Spectral Dynamics numeric controls expose nested keyframe paths; the selected band has an all-numeric stopwatch, and the EQ stack item header can write all numeric EQ keyframes at the playhead. Spectral Dynamics uses STFT overlap-add processing to compress or expand only bins inside the selected band's frequency range, so narrow resonances can be controlled without broad static EQ movement.
- The flex EQ analyzer is sampled at display rate: the audio routing manager (master bus, MIDI node routes) and the audio sync handler (routed media elements) register live spectrum taps in `runtimeSpectrumTaps`, and the EQ reads the tap once per animation frame with attack/release easing. Meter-bus snapshots remain the fallback for scopes without a live tap, so the analyzer does not depend on meter publish cadence or the engine render loop. When the spectrum source stops (playback stop, route teardown), the trace releases to the silence floor and clears instead of freezing the last frame. Band drags coalesce param commits to at most one store update per frame, and the EQ canvas redraws without per-frame layout reads.
- `audio-eq` character modes are rendered as part of the EQ instance: `clean` is transparent, `subtle` adds gentle transformer-style saturation, and `warm` adds stronger bounded tube-style saturation after the filters. Static linear-phase EQ renders through a compensated FFT/FIR processor in the offline/export path and declares explicit latency for render planning; dynamic and Spectral Dynamics bands continue through their dedicated sample processors.
- Steeper low/high cuts and shelves are rendered through deterministic biquad cascades in the response graph, live route, processed previews, and export. Brickwall low/high cuts map to the steepest bounded cascade in the current zero-latency path.
- The audio engine keeps a project-wide EQ instance registry that collects clip, track, and master EQ instances through the same canonical normalizer.
- The audio Properties tabs expose registry-backed FX stacks for adding, reordering, bypassing, removing, and editing clip `audioState.effectStack`, track `audioState.effectStack`, and `masterAudioState.effectStack` effects. EQ is an optional stack insert like the other audio effects; clip-level EQs are editable when they exist on the clip. Static default effects stay no-op; non-default signal-shaping params invalidate only processed analysis refs.
- Static and automated `audio-volume` changes are handled as output/display gain. They do not invalidate source artifacts or processed waveform/spectrogram/loudness/beat/frequency refs; normalize, EQ, filter, dynamics, time, spectral gate, saturation, utility channel processors, speed, reverse, and edit-stack changes remain signal-shaping and invalidate processed refs. EQ Band Solo is display/live-audition state only: live routing can isolate soloed bands, while export/offline render and processed-analysis identity continue to use the full audible EQ state.
- The `Keep Pitch` toggle maps to the clip-level `preservesPitch` flag.
- The tab displays lazy default values for missing `audio-volume` and creates the effect only when the user edits volume, so opening Properties does not dirty history. EQ is not created by opening the tab; users add it from the `Audio FX Stack`.

Live routing uses `audioRoutingManager` when EQ, pan, above-unity gain, Aux send gain, runtime metering, or browser-supported registry processors are active. Each live track route feeds a shared master bus; track meters are tapped after clip/track processing and before master processing/fader, while the master meter is tapped from the post-master output. When playback stops, routed meters continue polling the Web Audio graph while delay/reverb/master tails are still audible, then clear after the tail decays. Current live processors include registry pan, parametric EQ, high-pass, low-pass, hum notch, de-click, noise reduction, spectral gate, compressor, de-esser, limiter, noise gate, expander, delay, reverb, saturation, polarity invert, mono sum, channel swap, and stereo split. Varispeed scrub audio mirrors the supported route contract for registry pan, parametric EQ, hum notch, de-click, noise reduction, spectral gate, limiter, noise gate, expander, saturation, polarity invert, mono sum, channel swap, and stereo split instead of silently dropping those processors. Normalize is render-time only because it needs full-buffer Peak/RMS/LUFS measurement before applying gain. If a route is pure gain at or below unity and no meter is needed, playback falls back to direct `element.volume` updates. At a cut inside one recording (the halves of a split clip) the next clip continues on the previous clip's element or audio proxy (a handoff); that proxy keeps its route until the handoff ends, so the cut does not drop out. A dropped audio proxy clone disposes its route, and a route removed while it is still being built (the AudioContext may be resuming) is cancelled instead of being created afterwards; parallel requests for one element share a single creation. Clips with a crossfade that blends sound (two audio clips, or Include audio) stay on their own element (not the source buffer mixer), and the faded-out sound's effect tail keeps the route of the element it played on, a cut handoff's proxy included; see Effects.md "Crossfade".

## Source loudness

Audio Envelope and the flock Audio Level read the loudness of the unprocessed source. It
belongs to the media file (`audioAnalysisRefs.loudnessEnvelopeId`), covers the whole file and is
saved with the project, so all clips of the file share it. Trim, offset, speed and reverse only
change where it is sampled. Clip volume and audio effects do not change it.

- `src/services/audio/sourceLoudness.ts` is the only place that resolves it. Do not read the
  reference directly, and do not use a clip's processed loudness: that runs in clip time.
- A missing analysis, or one whose stored data is gone, is made in the background, one file at a
  time. **Loudness > Generate** on an unprocessed clip stores its result on the media file too.
- Files over 1 GB are not analyzed automatically, because decoding reads the whole file into
  memory. **Analyze loudness** in the Audio Envelope inspector starts them, and retries a failure.
- An offline file is named as offline and is tried again after it is relinked.
- Every export of the timeline (MP4/WebM, HAP, FFmpeg, GIF, images) waits for the analysis before the
  first frame. If a driven parameter cannot get it, the Export panel names the clip and the reason
  beside the Export button and during the run (on the phone in the export sheet). `debugExport`
  returns the same lines as `warnings`.
- A composition has no media file: its clip needs **Loudness > Generate** once, without speed,
  reverse or audio effects.
