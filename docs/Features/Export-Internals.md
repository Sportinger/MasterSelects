[Back to Export](./Export.md)

# Export internals

For developers and agents. User docs: [Export](./Export.md), [The Export panel](./Export-Panel.md), [Formats](./Export-Formats.md) and [When an export goes wrong](./Export-Problems.md). Decoding and encoding details: [Fast and Precise export: inside](./Export-Decoding-Internals.md).

## Panel behavior

The Export panel offers four video methods:

- **WebCodecs Fast**: the browser's hardware encoder, frame by frame. The default.
- **HTMLVideo Precise**: seeks each frame with the browser's own video player; slower, the safe choice for files or timing that the fast path cannot handle.
- **FFmpeg CPU**: the FFmpeg build that runs in the browser, for intermediates such as ProRes or DNxHR (only where that build is available; load it with **Load FFmpeg Runtime**).
- **HAP GPU**: HAP files for media servers and show playback ([Browser-Native HAP Export](#browser-native-hap-export)).

FCPXML is a container choice of its own, under **Timeline**.

1. **Presets**: the **Preset** list holds the project's saved export settings; choosing one loads it. **Save** stores the current settings under a name, **Update** overwrites the selected preset. For a video export whose range holds storyboard scenes, a **Storyboard output** row follows (not while a batch is queued): **Normal video** (blocked while a scene has no accepted media) or **Animatic (slates + stills)**, which renders empty scenes as labelled slates.
2. **Output**: **Same as composition** keeps resolution and frame rate in step with the active composition: open another composition and the export takes its size and frame rate. It is on in a new project. **Name** is the file name, **Container** chooses the deliverable, grouped as Video, Image, Audio and Timeline (`.fcpxml`), and **Method** chooses how a video is encoded. While others work on a shared project, **Render on** lets one of their computers render a video export; that person is asked first (**Allow** or **Not now**), and the finished file comes to you ([Working together](./guides/working-together.md#export)).
3. **Video** (**Image** for a still or image sequence, **GIF** for an animated GIF): the switch in its header turns the picture off for an audio-only export. Below it: codec, resolution, frame rate, rate control and bitrate, and under **Alpha** the **Alpha Channel** and **Stacked Alpha** options. Animated GIF shows its palette controls here.
4. **Audio**: the switch in its header turns sound off for a silent video. Below it: codec, sample rate, bitrate for compressed audio and **Normalize** under Processing. MP4 uses AAC; where the browser cannot encode AAC (Chrome on Linux, as in the picture), it falls back to Opus and the codec reads **OPUS (fallback)**. On Linux a banner also says so ([Linux: H.265 and AAC](#linux-h265-and-aac)).
5. **Range & Summary** (closed at first): **Range** is **Full timeline** or **In / Out markers**, followed by the timecode, duration, frame count, output size and the estimated file size.
6. **Render Quality** (closed at first, for video and images): how 3D scenes are rendered ([Render Quality](#render-quality)).
7. The green **Export** button, with the estimated size beside its label. On a phone you swipe it instead of pressing it.

Two more sections appear above the Export button only when needed: **Batch Export** when you drag video, audio or image items from the Media panel onto it (it lists them as a queue; **All same** shares one set of settings between them), and **Glyph Artifacts** (closed at first) when the selected clip has a Glyph effect; it exports the effect's cell grid as files ([Glyph Artifact Export](#glyph-artifact-export)).

When the export does not follow the composition and has another picture shape, the **Video** (or **Image**) section says so under the size, for example "The composition is 788×576. A 1080×1920 export adds black bars." Another frame rate gets its own note. Tick **Same as composition** and both are gone.

While a video export runs, the preview shows the frame that is being written, in the shape of the export. Red **Cancel** discards the run and yellow **Finish File Early** finishes the current frame, closes the file and downloads what is done so far. Finish File Early becomes available after the first frame with WebCodecs, HTMLVideo, FFmpeg and HAP; it is not offered while the export prepares or finalises, and not for audio-only, GIF, image-sequence or batch exports. The audio ends with the shortened video.

If a video export fails after it has written frames, it does the same by itself: the file is closed after the last good frame and kept (a chosen file stays on disk, otherwise it is downloaded), and the error names the timecode and frame where it stops. Export the rest with the In point at that timecode and join the two files. The export statistics can never end a run: they summarize any length, and a failure there is only logged.

A video export with sound keeps its encoded audio in browser storage. The next export of the same range with unchanged sound reuses it and starts with the picture right away, also after a reload. Only what changes the sound counts: audio clips and their timing, effects, keyframes, nested compositions, audio tracks, the master bus and the audio settings. Loading state, analysis results, transcripts and track layout do not.

Narrow panels never scroll sideways: rows stack into one column as the panel gets narrower. Export settings, presets and the batch queue are saved with the project; changing them is not an undo step. **Same as composition** is saved too, separately for resolution and frame rate (the two boxes beside those rows). A size or frame rate you set yourself, a preset that holds one, or a format set from the phone turns it off for that value. A project saved before this was stored keeps following the composition when its saved size was the size of the active composition, or a custom size whose size and frame rate are exactly those of another composition in the project; any other saved size stays as you left it.

## Long exports go to disk

The in-memory muxer target gives up at 4 GB, and only when it finishes the file: production
3.3.0 lost three runs of about 30 minutes each to "ArrayBuffer exceeded maximum size". From an
estimated 1 GB on (bitrate times range, `engine/export/exportDiskSpill.ts`) the file is written
to the origin private file system while it encodes, with 16 MB write blocks and the MP4 index at
the end instead of fast start. Audio is encoded first and enters the file next to the video of
the same time, so the file stays in time order. The result is a file-backed Blob: neither the
packets nor the finished file have to fit into memory.

- The file stays in the `export-spill` folder of browser storage until the next disk export, or
  until the next app start once it is an hour old, because the browser reads it while saving.
- An export up to 4 GB that does not fit into the free browser storage stays in memory. A larger
  one stops before encoding and says how much is missing.
- The export panel checks this when Export is clicked. Chrome grants a site only about 10 GB, also
  with far more free disk space and after a restart, so a browser export that will not fit opens a save
  dialog instead and is written straight into the chosen file (`engine/export/exportFileTarget.ts`);
  nothing is downloaded afterwards. Only when no file can be picked, or the dialog is cancelled, does a
  short notice above the Export button name the size, the granted storage and the highest video bitrate
  that fits. The notice disappears as soon as the export settings change.
- If that check or the save dialog fails (the browser refuses `showSaveFilePicker` outside a click,
  for example), the panel shows "Export did not start: …" and logs it (`ExportStart`,
  `src/components/export/exportStartFailure.ts`); it used to be dropped without a word.
- A private window cannot be told apart beforehand: Chrome reports 10 GB of storage there and refuses
  writes at about 1 GB (measured). When the disk fills up during the export, one that fits into memory
  starts over there; a larger one stops at once and suggests a normal window.
- Without usable OPFS (Firefox Private Browsing, Safari before 26) an export up to 4 GB stays in
  memory, and a larger one stops before encoding.
- In development `localStorage['ms.export.diskMinBytes']` lowers the threshold for tests.

## Render quality

Single-sample Raster exports show frame progress only, without a flashing sample
counter. Multi-sample renders keep their sample progress visible between frames;
Denoise appears only when the renderer has enabled that pass. Raster sub-samples
also improve edge antialiasing with the physical camera bypassed; one sub-sample
means one ordinary render, not path tracing.

**Raster is the default for new exports.** Choose Path Traced explicitly, or choose
Composition to follow its render engine. Saved explicit choices remain intact.

**Render Quality** sets how 3D scenes are rendered for export: the engine
(composition setting or override), raster sub-samples (jittered antialiasing, and
motion blur when the camera shutter is open), and for path traced scenes the samples
per pixel, an adaptive threshold (pixels stop once their error is below it, after 16
samples), a time limit per frame and OIDN denoising. Path traced frames render
bit-identically across exports. The progress shows a second level for the current
frame: samples → denoise → encode, with the remaining time. See
[Path Tracing](./Path-Tracing.md). Export samples wait for pending geometry before
accumulating, including motion-blur time slices, so placeholder frames are never
counted as completed samples. Diagnostics include the render quality and render time.

## Export presets

- Presets are stored per project, not in browser-only local storage.
- `Save` prompts for a name and creates a new preset or overwrites an existing preset with the same name.
- `Update` overwrites the currently selected preset without asking for a new name.
- Choosing a preset in the list loads it into the live export settings.
- Presets and the current export settings are written into the project UI state and restored with the project.

## Output codec support

### WebCodecs / HTMLVideo Export

Supported containers:

- MP4
- WebM

Supported codecs are checked at runtime:

- H.264
- H.265
- VP9
- AV1

### Runtime Behavior

- WebM is limited to VP9 or AV1.
- MP4 accepts the full codec list, but browser support is checked with `VideoEncoder.isConfigSupported()`.
- Unsupported combinations are not silently promised by the docs; they must pass the runtime checks or be remapped by the encoder logic.
- The selected bitrate is passed into `VideoEncoder`, but in the WebCodecs path it is a target, not a guaranteed final file bitrate.
- `rateControl = cbr` maps to `VideoEncoderConfig.bitrateMode = "constant"` and falls back to variable bitrate if constant mode is rejected during encoder configuration.
- Browser encoders can undershoot the requested bitrate on simple material, so the panel treats file size as a target estimate rather than an exact promise.
- Codec strings carry the smallest standard level that fits the export size and frame rate (for example HEVC Level 5.1 and H.264 Level 5.2 for 3840x2160 at 60 fps); small exports keep the historical defaults.
- Chrome on Windows advertises hardware encoders above 1080p with at most 30 fps even when they encode faster. When the real frame rate is rejected, export retries with a 30 fps rate-control hint and a bitrate scaled by 30/fps, so the file keeps the requested bits per second; frame timestamps keep the real rate (verified: 3840x2160 HEVC at 60 fps and 15 Mbps on an RTX 5080 laptop). Hardware configs are preferred over software ones at the real rate.
- Dense particle material needs far higher bitrates than camera footage; 4K60 HEVC of fine point clouds looks soft below roughly 60 Mbps.
- When the browser closes a video encoder after an encode error (often after a GPU or driver reset), the export fails with that error ("The video encoder stopped (OperationError: Encoding error.) …") instead of the follow-up "Cannot call 'encode' on a closed codec".
- One tab renders one export at a time (export run job budget 1). Every path out of an export attempt releases its run job; a later export that is refused names what still holds the slot ("Another export is still running in this tab: a fast export (video-bake-….mp4) started 4 min ago …") instead of a budget code. Composition video bakes use the same slot; unbaking or removing a running bake region stops its render.
- Encoder backpressure waits for encoded output instead of flushing, so hardware encoders keep their GOP and rate control. At least eight frames may be in flight (bounded by a 384 MB ceiling, so 8K stays at two) because hardware encoders hold several frames before their first output.
- Motion frame state is validated once per frame: replicator evaluations and modifier plans created by the frame runtime are sealed and proven by their input key instead of being re-evaluated and compared as JSON.

## Linux: H.265 and AAC

Chrome on Linux has no AAC encoder and usually cannot encode H.265; H.265 decoding depends on the graphics hardware. On Linux only, a banner at the top of the editor tells you when this affects your work, says what happens instead and what you can do. **✕** closes it for good: each notice is remembered on its own, also after a reload. The software-decoding notice for H.265 playback appears only once per browser and fades out after 15 seconds by itself, because it comes back on every project open otherwise.

| When | Banner |
|---|---|
| You click the greyed-out **H.265 (HEVC)** codec, a preset or saved setting asks for H.265 (the export switches to H.264), or an export starts with H.265 | H.265 encoding is not available: choose H.264, VP9 or AV1 (the FFmpeg export has no H.265 either), or use Chrome on Windows or macOS. |
| You choose a browser MP4 export with audio (container, method, audio switch, preset) or start one | AAC is not available: the MP4 gets Opus audio, which QuickTime and some editors cannot open. For AAC choose the **.mov** container (FFmpeg export with AAC audio), or use Chrome on Windows or macOS. |
| An H.265 clip is imported or opened and the browser cannot decode it | The clip is decoded in software on several CPU threads ([HEVC Decoding](./HEVC-Decoding.md)), which needs more CPU than hardware decoding; if playback stutters, convert it to H.264, or use Chrome on Windows or macOS. Where the threaded decoder cannot run, the banner says that playback and export are slower. |

The banner appears only when the browser's own check (`VideoEncoder`/`AudioEncoder`/`VideoDecoder.isConfigSupported()` with the configuration the export or clip actually uses) says no; never on Windows or macOS, never when the check passes. Opening the panel with saved MP4 settings stays quiet until you change them or start the export. The fallback is logged once per session under `LinuxCodecNotice`, also after the banner was closed. Code: `src/services/codecNotices/` (decision and texts), `src/components/common/LinuxCodecNotices.tsx`; closed notices are stored in `uiSettingsStore.dismissedCodecNotices`.

## Colour of transparent pixels

The export readback is the compositor's result: colour premultiplied by alpha, which is the picture over black. Formats that keep alpha store straight colour, so the runners turn it straight before encoding (`straightenExportAlpha` in `src/components/export/runners/runnerUtils.ts`; alpha 0 becomes transparent black, opaque pixels stay bit for bit).

| Format | Expects | Writes now | Before this fix |
|---|---|---|---|
| HAP Alpha | straight colour | straight | premultiplied, soft edges too dark |
| DXV with alpha | premultiplied DXT5 | straight input, which the DXV encoder premultiplies itself | (new) |
| ProRes 4444, FFV1, UT Video with **Alpha Channel** | straight | straight | premultiplied |
| PNG / WebP still and image sequence | straight | straight | premultiplied |
| JPEG / BMP still and sequence (no alpha) | picture over black | picture over black | too dark: the encoder mattes over black, which multiplied the colour by alpha a second time |
| GIF with **Transparency** (browser and FFmpeg encoder) | one-bit alpha, straight colour for the kept pixels | straight; the browser encoder decides each pixel at the **Alpha Threshold** before the palette is built | browser: kept edge pixels too dark; FFmpeg: transparency dropped unless the panel's video codec happened to support alpha |
| GIF without **Transparency** | picture over black | unchanged | unchanged |
| WebM VP9 with alpha | not offered for export | — | — |
| Stacked Alpha (MP4) | picture over black on top, alpha below | unchanged | unchanged |
| Video without **Alpha Channel** | picture over black | unchanged | unchanged |

Opaque exports are bit-identical before and after (checked with PNG, HAP and ProRes 4444 of an H.264 source).

## Stacked Alpha Export

`stackedAlpha` is supported in the WebCodecs / HTMLVideo export path.

### How It Works

- The export canvas height is doubled.
- The top half contains RGB.
- The bottom half contains alpha as grayscale.
- `OutputPipeline` mode `2` and `ExportCanvasManager` handle the stacked-alpha render path.

### Limitation

- This is a stacked-alpha format, not a conventional single-layer transparent video container.

## Animated GIF Export

Animated GIF is exposed as `.gif` in the video container group.

### Browser GIF Mode

- Available from the WebCodecs / HTMLVideo workflow selector, but GIF is not a WebCodecs codec.
- Uses the same frame-accurate browser render path, then encodes indexed GIF frames with the `gifenc` JavaScript encoder.
- Supports palette size, global vs per-frame palette mode, forever/once/count loop modes, transparent or opaque GIF output, and binary alpha threshold.
- Uses fast quantization without dithering because `gifenc` has no dithering support.
- Does not support audio.
- Uses the GIF size estimator instead of video bitrate math.
- Stops before rendering when the selected range would exceed the browser encoder's memory budget; use FFmpeg GIF or reduce duration, FPS, or resolution for larger exports.

### FFmpeg GIF Mode

- Available from the FFmpeg workflow selector.
- Uses FFmpeg `palettegen` and `paletteuse` for palette-quality output.
- Supports palette size, global/per-frame palette behavior, dithering, Bayer scale, forever/once/count loop modes, transparent or opaque GIF output, transparency threshold, and frame-difference optimization.
- Does not extract or mux audio.

### Size Estimation

- GIF estimates are based on output pixels, frame count, palette size, dither mode, palette mode, transparency mode, and optimization settings.
- The panel shows a single estimate and a content-dependent range because GIF LZW compression varies heavily with motion, noise, and transparency.
- MP4/WebM estimates continue to use bitrate targets.

## Audio Export

Audio export is handled separately from the video encoder.

### Current Flow

- Audio is extracted from the selected timeline range.
- `AudioExportPipeline` renders the mixed audio through the same clip-local path used for processed timeline waveforms.
- Audio-only WAV export writes the mixed `AudioBuffer` as 16-bit PCM WAV.
- WebCodecs export can mux the audio chunks into the final file.

### Supported Behavior

- Audio-only export supports uncompressed WAV (`.wav`) without WebCodecs audio encoding.
- Audio-only export supports MP3 (`.mp3`) through the browser-side Mediabunny MP3 encoder package, without the Native Helper.
- Browser-compressed audio-only export writes AAC (`.aac`) or Opus (`.ogg`), according to runtime support.
- AAC is the MP4 default. Browser exports default to 192 kbps and retry with a Chromium-compatible AAC bitrate when the requested bitrate is unsupported.
- Opus is used for WebM when supported.
- Clip-local trim, region edit-stack operations including paste/insert/delete silence, reverse, speed/pitch, mute, EQ, and volume are rendered before mixing.
- If the browser cannot encode a usable audio format, the export can proceed without audio.

### Limitation

- AAC exports (Windows, macOS) start without pre-roll, so the first 20 ms of audio are nearly silent. Picture and sound stay in sync. A real fix needs an edit list in the MP4 (`aac-first-frame-attenuated` in `tests/playwright/export/fast/sources.spec.ts`).
- Audio availability is determined by browser and container support; export may proceed without audio when no supported format is available.

## Image Export

Image export can render a single composited frame at the current playhead position or a numbered still-image sequence over the selected range.

### Supported Formats

- PNG
- JPG
- WebP
- BMP

### Current Behavior

- A visual clip's **Export Current Frame** context-menu command renders the whole active composition at its full resolution, independent of preview quality. Its JPG has a black background, without preview overlays. Use the export panel's PNG or WebP format for transparency.
- Timeline `Current frame` mode does not use the In/Out range. It renders only the current playhead frame. Direct source batch export instead encodes the complete source image.
- `Image sequence` mode uses the normal export range, including `In / Out markers`, renders at the selected frame rate, and writes numbered image files into a user-selected folder when the browser supports File System Access.
- Browsers without folder write access fall back to a ZIP download.
- Custom resolution still applies before the image is written.
- PNG and BMP are exported losslessly.
- JPG and WebP expose a quality control in the panel.
- Audio is ignored while image export is active.

### Glyph Artifact Export

When the selected clip has a Glyph effect, the **Glyph Artifacts** section of the
Export panel can export the exact cell result independently of the normal raster
deliverable:

- **TXT** writes the character grid as plain UTF-8 text.
- **SVG** creates real vector `<text>` cells; it does not embed a raster frame.
- **Web Pack** bundles TXT, SVG, metadata, and optional gzip tracking sidecar
  data in a ZIP.

The exporter uses the same grid/ramp contract as the GPU glyph path. Files and
Blobs are created only for the download operation and are never stored in
durable project state.

### Batch Source Export

- Media files can be queued for batch export from the export panel.
- The queue can use each job's own settings or apply one shared technical configuration while retaining individual file names.
- Direct source jobs bypass timeline-only outputs and In/Out markers; source images are exported at the selected output resolution.

## Browser-Native HAP Export

HAP is a dedicated browser encoder choice rather than an FFmpeg codec. It
produces QuickTime `.mov` files through the WebGPU block encoder and exposes
HAP, HAP Alpha, and HAP Q formats for VJ and media-server playback. The export
summary, size estimate, progress UI, persistent presets, and project settings
all treat HAP as its own encoder; video exports use PCM audio when audio is
included.

The block encoder (`src/engine/hap/hapBlockEncode.wgsl`, CPU twin
`src/services/hap/dxtEncodeCpu.ts`) is ported from hap-web: bounding box with
a 1/16 inset, the diagonal chosen from the colour covariance, then two
least-squares passes for colour and single-channel endpoints, all in integers.
GPU and CPU therefore write the same bytes (checked on seven 1080p and two
synthetic pictures in all three formats), and `tests/unit/hapBlockEncode.test.ts`
pins them to hap-web's own digests. Against FFmpeg's `-c:v hap` on the Effect
Lab pictures (`tools/hap-probe/hapQuality.ts`, both decoded by FFmpeg): HAP
39.05 dB (FFmpeg 40.00, before the port 37.60), HAP Q 44.14 dB (FFmpeg 43.80,
before 42.02). Photos come out 0.1 to 0.4 dB above FFmpeg; flat title
graphics stay below it.

**DXV GPU** runs through the same texture export runner
(`src/components/export/runners/textureExportRunner.ts`; HAP and DXV each
contribute a small codec description). It writes DXV 3 "Normal Quality":
DXT1 without alpha, or DXT5 when the Alpha Channel switch is on (the codec
choice "with Alpha" sets it; no extra stored setting). HAP's block encoder
(WebGPU, CPU worker fallback) compresses each frame as BC1 or as BC3 with
premultiplied colour (`bc3-premultiplied`), `src/workers/dxvEncodeWorker.ts`
pads the blocks to a 16 × 16 pixel grid and packs them (DXT1 like FFmpeg's
`dxv` encoder), and the shared QuickTime writer stores them as `DXD3`
(depth 24, with alpha 32). Details:
[DXV video](./DXV.md#technical-details).

## FFmpeg Export

The FFmpeg path is a separate CPU-based export pipeline.

### Current Build Characteristics

- Loads the FFmpeg core from the local `/ffmpeg` path on demand.
- Runs FFmpeg synchronously; the UI is blocked while one segment or the final join is encoding.
- Reports progress from FFmpeg log output where possible.
- Streams frames in bounded segments (`src/engine/ffmpeg/bridge/ffmpegFrameStream.ts`): rendered frames fill one reused RGBA buffer of about 256 MB (32 frames at 1080p, 8 at 4K); each full buffer is encoded into a compressed segment file in the FFmpeg memory filesystem, and the end of the export joins all segments with the concat demuxer (stream copy) and encodes the audio once. All FFmpeg export codecs are intra-only, so the copy join is exact. GIF segments are a lossless UT Video intermediate and the join runs the palette pass for the whole clip.
- Peak raw memory is therefore one segment, independent of the export length. What still grows with the length is the compressed file: the segments, then the joined file and its copy for the download (roughly 2-3x the final file size at the end). Example: 20 s of 1080p30 ProRes 422 HQ is about 550 MB of output instead of 4.6 GB of raw frames; 600 frames of 720p MJPEG peaked at about 480 MB of buffers in a Node run of the real FFmpeg core instead of 2.1 GB raw. The practical limit is the encoded size, so heavy profiles (ProRes 4444 XQ, FFV1, UT Video) reach it first.
- Out of memory is reported by stage: the segment buffer (halved automatically down to one frame before giving up), the encoded segments, or the finished file. Each message names the size and suggests a more compact codec or profile, a shorter range, or WebCodecs.
- Cancel takes effect at the next segment boundary, including during encoding; temporary files are removed.
- One core runs every segment. FFmpeg leaves each command through `exit()`, which costs 224 bytes of the core's 64 KB wasm stack; `bridge/ffmpegCoreRun.ts` puts the stack pointer back after every command. Without that, 1080p MJPEG crashed at segment 37 and ProRes at segment 147 ("memory access out of bounds"). When a core still crashes, the encoded segments move to a freshly loaded core and the same segment (or the final join) runs once more; a second crash at the same point ends the export with a message.
- Known pre-existing quirk: MXF with PCM audio drops the last video frame in this FFmpeg 5.1 core, with or without segments.

### Supported Video Codecs

- ProRes
- DNxHR / DNxHD family
- FFV1
- UTVideo
- MJPEG
- Animated GIF

### Supported Containers

- MOV
- MKV
- AVI
- MXF
- GIF

### Current Limitations

- GIF export is silent.
- This build does not expose a shared decoder pool.
- Multi-threaded mode is only reported as a capability check; the exported core path is synchronous.
- `callMain()` blocks while encoding, so it is not the same runtime profile as the WebCodecs path.

## FCPXML Export

FCPXML export is available through the container chooser as `.fcpxml`.

### What It Exports

- Timeline structure
- Clip timing
- Basic audio placement, with lanes for audio

### What It Does Not Export

- Compositions are skipped
- Text clips are skipped
- Video track layout: the video clips of all tracks go into one spine without lanes, so overlapping clips do not keep their tracks
- The XML points back to media by file reference, so it is an interchange file, not a self-contained rendered deliverable

### Limitation

- This is useful for NLE round-tripping, not for final media delivery.

## Frame Export

Still-image export renders the current composited frame through an export render session.

### Current Path

- The runner reads back the rendered RGBA pixels.
- It encodes the pixels as PNG, JPG, WebP, or BMP according to the selected image format.

### Limitation

- Still-image and image-sequence paths use CPU pixel readback.

## Current Limitations

- Preview and export are separate pipelines, even though they reuse the same engine.
- Precise export still depends on browser media readiness and seek behavior.
- FFmpeg export is blocking.
- The exporter does not provide a true multi-pass render pipeline.

## Sources

Key implementation files:

- `src/components/export/ExportPanel.tsx`
- `src/components/export/useExportState.ts`
- `src/components/export/useExportRunController.ts`
- `src/components/export/exportHelpers.ts`
- `src/components/export/runners/`
- `src/components/export/panel/`
- `src/engine/export/FrameExporter.ts`
- `src/engine/export/ClipPreparation.ts`
- `src/engine/export/BrowserGifExporter.ts`
- `src/engine/export/ImageSequenceExporter.ts`
- `src/engine/export/VideoSeeker.ts`
- `src/engine/export/VideoEncoderWrapper.ts`
- `src/engine/export/codecHelpers.ts`
- `src/engine/managers/ExportCanvasManager.ts`
- `src/engine/pipeline/OutputPipeline.ts`
- `src/services/export/fcpxmlExport.ts`
- `src/engine/ffmpeg/FFmpegBridge.ts`
- `src/engine/ffmpeg/codecs.ts`
