[Back to AI chat](./AI-Integration.md)

# Roto, transcription and MIDI: inside

For developers and agents. User docs: [AI chat](./AI-Integration.md), [What the agent can do](./AI-Agent-Tools.md), [Transcription](./Transcription.md) and [Roto and segmentation](./Roto-And-Segmentation.md). Routes and lifecycles: [Kernel Client](./Kernel-Client.md). Chat, tools and hosted AI: [AI chat internals](./AI-Integration-Internals.md).

## AI Segmentation and MatAnyone2

### Browser Roto (SAM 2.1)

**AI Segment → Browser Roto** is independent of the Native Helper. It uses the
full SAM 2.1 Hiera-Tiny video export: image encoder, mask decoder, memory encoder,
memory attention and temporal object pointers. The pinned model download is
190,072,872 bytes, SHA-256 verified and cached in the browser. WebGPU is required.
The ONNX conversion is from `square-zero-labs/sam2.1-tiny-video-onnx`, revision
`3b2984dd865f6e9d2cc6aed0be6a5a5c2eb352ce` (Apache-2.0).

1. Select a video clip and open **AI Segment > Browser Roto**. **Edit in Preview**
   is enabled initially: click directly on the object in the main Preview. The
   corresponding source frame loads automatically. **Use current frame** is also
   available, and **Detail preview** opens an optional raw-source view.
2. Click **Include** points on the object and **Exclude** points on unwanted
   regions. Right-click or Ctrl/Command-click also excludes. **Undo point** revises
   the current selection. The first inference downloads and loads the model if needed.
3. Set **Track range (s)** and track forward or backward. Both passes start from
   a user-authored reference. Source frame timestamps, including variable frame
   durations, determine the stored masks.
4. Navigate with the source-frame buttons or **Source time → Go to source time**.
   Add points on a problem frame and rerun the relevant direction. Existing user
   anchors reinitialize the model when reached; masks outside the pass are kept.
5. The main Preview shows the blue mask at the current playhead, accounting for
   clip position, scale, rotation, anchor and source crop. Tracking pauses playback
   and moves the playhead to each computed source frame, so the video and blue
   selection advance in the main Preview. Scrub to inspect tracked
   frames, then click to correct. Selection is disabled during playback, processing
   or on a locked track. **Edit in Preview** returns normal Preview interactions
   when turned off; the overlay is never included in composition exports.
   Use **Detail preview > Zoom** (Fit, 200%, 400%) and scroll for precise points.
   **Mask edges** adjusts expansion/shrinkage and edge softness in mask-resolution
   pixels. Both controls are reversible; preview and exports use the same alpha.
   Keyboard users can move the canvas cursor with arrow keys (Shift: ten pixels)
   and press Enter to add a point, or Ctrl/Command+Enter to exclude.
6. Inspect **Selection overlay**, **Mask**, **Cutout**, or **Source**, then choose
   **Mask video to Media**. The grayscale H.264 video is copied into the project;
   white selects the object. Its filename/status records the source-time origin.
   **Cutout to Media** instead exports source RGB with a VP9/WebM alpha sidecar in
   the container. Both exports exclude source audio and clip effects and use source
   timing; position or retime the imported asset to match an edited timeline clip.
7. **Convert to clip mask** creates an animated, editable mask under
   **Properties > Masks**, with held path keyframes at composition frame times.
   Source trims, reverse playback and speed curves are baked into those times.
   The mask intersects existing clip masks and is empty outside tracked coverage.
   Conversion preserves pixel contours, holes and disconnected regions as one
   path with retraced connecting segments; edge softness becomes editable mask
   feathering and can differ slightly from the bitmap preview. The new mask is
   saved with the project and conversion is one undo step. Later tracking changes
   do not update it automatically. Conversion is limited to 18,000 output frames
   and 300,000 stored vertices; use a shorter clip or mask-video export above that.

The source preview is limited to a 1024-pixel edge. Segmentation retains holes
and disconnected regions, but produces binary membership rather than estimated
hair/transparency alpha. Edge softness is geometric feathering, not learned
matting. Image-warping effects are not inverted by the main Preview selection;
use the raw Detail preview for those clips. The H.264 mask video is lossy. Masks, correction points and edge settings
survive panel and clip switches in the same editor tab; inactive decoders are
released. Export or convert to a clip mask before reloading, closing the editor
or changing projects. Converted clip masks remain in the saved project.
Replacing a source or changing its trim resets that clip's session. **Clear clip
masks** frees its mask memory explicitly. The shared mask budget is 256 MiB;
tracking stops at the budget without silently evicting other clips. Each pass covers
up to 30 source seconds. Export refuses coverage gaps. **Stop rotoscoping** stops
the worker, retaining completed masks and the verified model cache. A subsequent
operation reloads cached models. Existing MatAnyone2 matting remains on its own tab.

### MatAnyone2 workflow (legacy SAM 2 and Paint selection)

The **MatAnyone2** tab combines two different mask sources:
- **SAM 2** runs locally in the browser for interactive segmentation and frame propagation
- **Paint** is a browser-only fallback that does not require a model download
- **MatAnyone2** is a separate native-helper-backed video matting step that consumes either mask source and produces a transparent foreground video plus an alpha sidecar

SAM 2 inference runs locally in the browser using ONNX Runtime with WebGPU acceleration. No API keys or cloud services are involved.
The ONNX Runtime WASM is fetched as a gzip file only when the build had to compress it for the 25 MiB Cloudflare Pages asset limit; otherwise (dev server, smaller runtime) the SAM 2 worker, like the Roto worker, lets ONNX Runtime load its own WASM instead of fetching the unreplaced build placeholder.

### Location
- **View → Panels → AI → AI Segment**, or a tab bar's **+ → AI → AI Segment**

### One-Time Model Download
On first use, the panel prompts for a one-time model download:
- **Model:** SAM 2 Hiera Small (fp16 encoder + ONNX decoder)
- **Total size:** about 103 MB
- **Storage:** Cached in the browser's Origin Private File System (OPFS)
- **Progress:** Download progress bar shown in the panel
- After download, the model auto-loads into ONNX sessions

### Model Lifecycle

| Status | Description |
|--------|-------------|
| Not Downloaded | Panel shows download prompt |
| Downloading | Progress bar with percentage |
| Downloaded | Cached in OPFS, auto-loading |
| Loading | Creating ONNX inference sessions |
| Ready | Green status dot, ready for segmentation |
| Error | Red status dot with error message and retry button |

### Point-Based Segmentation
Once SAM 2 is ready and a clip is selected:

1. Activate segmentation mode
2. Left-click to place foreground points
3. Right-click to place background points
4. Each point triggers an immediate decode pass
5. Points are listed in the panel and can be removed individually

The Auto-Detect button places a center point and runs a full encode + decode cycle for a quick initial mask.

### Paint Mode
Paint mode is the simpler browser-local alternative:
- Works without SAM 2 or a model download
- Uses a dedicated canvas overlay on top of the preview
- Supports brush size and eraser mode
- Produces the mask blob that MatAnyone2 consumes in step 2

### Preview Overlay
When SAM 2 is active, the preview overlay shows:
- A semi-transparent blue mask visualization
- Green foreground and red background points
- A processing indicator while inference runs
- A crosshair cursor for point placement

### Display Settings

| Setting | Range | Description |
|---------|-------|-------------|
| Opacity | 0-100% | Transparency of the mask overlay |
| Feather | 0-50px | Edge softness of the mask |
| Invert Mask | On/Off | Swap foreground and background regions |

### Video Propagation
After creating a mask on the current frame, SAM 2 can propagate it forward:
- Forward propagates the mask up to 150 frames
- Progress bar and percentage are shown during propagation
- Stop cancels propagation at any time
- Each propagated frame is RLE-compressed and stored efficiently in memory

### MatAnyone2 Stage
MatAnyone2 is the second step in the workflow:
- Requires the Native Helper to be connected
- Runs only on an accessible NVIDIA CUDA GPU; setup and server start fail closed instead of falling back to CPU
- Uses either the painted mask or the SAM 2 live mask
- Converts composition-space paint/SAM2 masks back into raw source space, including source crop, aspect, scale, position, and 2D/3D rotation
- Starts on the exact source frame where the mask was created and renders only the remaining selected source range
- Preserves constant clip speed and aligns the imported result to the corresponding timeline time; reverse and variable-speed clips request a bake instead of producing a silently misaligned matte
- Writes the job mask and native-helper output into a project-local `MatAnyone2/` folder
- Encodes a real alpha plane in VP9/WebM; the separate alpha WebM remains a diagnostic/interop sidecar
- Imports the transparent foreground into Media Pool `AI Gen / Matting`
- Copies imported outputs into project `Raw/MatAnyone2/...` so generated mattes survive reloads and project moves
- Places the transparent foreground on a new video track aligned to the mask frame when using `Import to Timeline`
- Exposes progress, job state, and hard cancellation; cancel stops the MatAnyone2 sidecar process tree and returns the stage to installed/not-running
- Shows a helper-unavailable state when the Native Helper is not connected

The helper installs a tested MatAnyone2 upstream revision rather than an unpinned branch head. Setup repairs stale installs, honors an explicitly configured Python interpreter, drains sidecar output continuously, and waits for real health instead of trusting cached process state.

MatAnyone2 is distributed under the NTU S-Lab License 1.0. The setup UI surfaces its non-commercial-use terms; commercial use requires separate permission from the authors.

### Workflow
```
1. Open AI Segment panel
2. Choose Paint or SAM2 as the mask source
3. Download SAM 2 only if you want the browser segmentation path
4. Select a video clip in the timeline
5. Create or refine the mask
6. Start MatAnyone2 through the Native Helper
7. Import or inspect the generated matte result
8. Clear All to reset and start over
```

## Local Music-to-MIDI

Timeline audio and video clips with audible audio expose **Music to MIDI...** next to **Stem Separation...**. The action renders the processed audible clip range, stages a temporary WAV through the Native Helper, transcribes it with a persistent local MuScriptor model, maps instrument groups to General MIDI, and commits all generated tracks/clips as one undo step.

MuScriptor is not a stem separator: it emits editable note timing, pitch, and instrument classes. The runtime and model cache are isolated from MatAnyone2. Published model weights are gated under CC BY-NC 4.0, so setup presents the license requirement and uses a transient user-supplied HuggingFace token only for the selected model download.

See [MuScriptor internals](./MuScriptor-Internals.md) for the complete runtime, mapping, license, and troubleshooting details.

## Transcription

### Provider modes

#### Local Whisper (Browser)
- Uses `@huggingface/transformers`
- Model selection is language-dependent: `Xenova/whisper-base.en` for English and `Xenova/whisper-base` for auto/multilingual
- No API key needed
- Dynamically imported on first use

#### OpenAI Whisper API
```
Endpoint: /v1/audio/transcriptions
Model: whisper-1
Format: verbose_json
Granularity: word
```
- Signed-in accounts can choose hosted OpenAI Whisper or Deepgram through
  MasterSelects credits. OpenAI costs 6 credits per minute and Deepgram costs
  13 credits per minute; both are rounded up to the next whole credit.
- Backend-free dev-login mocks do not enable hosted AI; local hosted-AI testing
  with `.dev.vars` or environment secrets requires `npm run dev:full` or
  `npm run dev:api` beside `npm run dev`.
- The chosen service is binding. Local Whisper stays on this device with or
  without a guest or account session: no sound is uploaded and no credits are
  spent. One resolver (`src/services/transcription/effectiveTranscriptionProvider.ts`)
  decides the service for the settings, the clip and media transcriber, the
  clip and media menus, Properties → Analysis, the phone captions and the AI
  tools.
- A hosted choice without a session, or with a known balance of 0 credits, does
  not start and does not switch to another service. It says why in place and
  offers the two ways forward: get credits, or use Local Whisper. Settings show
  the same reason under the service list.
- Timeline clip context menus show the chosen service in the
  `Transcribe (...)` label so the current model path is visible before work
  starts, and include `Transcription Settings...` directly below it for one-click
  provider changes from the editing workflow. Properties → Analysis names its
  button the same way: `Transcribe (Local Whisper)`, `Transcribe (Best Quality)`,
  or `Re-transcribe (...)` once words exist.
- The AI tools `startClipTranscription` and `startMediaTranscription`, and Story's
  source preparation, use Best Quality unless the user chose Local Whisper; then
  they stay local and say so in the tool result. They check session and credits
  before starting: a blocked hosted run returns an error with the reason and the
  two ways forward instead of reporting a run as started.

#### Deepgram
```
Endpoint: /v1/listen
Model: nova-3
Features: Smart formatting, word timestamps/confidence, automatic language detection, speaker diarization v2
```

- Signed-in Deepgram requests use the Cloudflare `DEEPGRAM_API_KEY` secret and
  the Nova-3 model, so the key never reaches the browser.
- Requests use `diarize_model=latest`, currently Deepgram's v2 batch
  diarizer, which enables diarization by itself, plus utterance detection.
  Per-word
  speaker labels, transcription confidence, speaker
  confidence, and source-relative word timestamps are retained in the
  MasterSelects transcript. An explicitly selected language restricts recognition
  to that language. With hosted Deepgram (including Best Quality), `Auto-Detect`
  uses Nova-3's multilingual mode (`language=multi`), which follows language
  switches within a recording, including German, English and French. Words stay
  in their spoken language; changing this setting does not translate or replace
  an existing transcript. See [Deepgram's language support](https://developers.deepgram.com/docs/language/).

#### Best Quality: Deepgram Text + OpenAI Speakers

Best Quality extracts each audio range once and runs Deepgram Nova-3 and OpenAI
`gpt-4o-transcribe-diarize` in parallel. Provider ownership is fixed and fully
deterministic:

- Deepgram owns the exact transcript text, word timestamps, punctuation, and
  per-word confidence. OpenAI text never replaces or challenges a Deepgram word.
- OpenAI owns the speaker partition. Its timestamped diarized segments are
  projected onto Deepgram words by word-center time, and speaker labels are
  canonicalized by first appearance (`Speaker 1`, `Speaker 2`, ...).
- If OpenAI diarization is unavailable, the completed Deepgram speaker labels
  remain as the fallback.

There is no provider-disagreement queue, red conflict state, or transcript
review agent in this mode. The result is ready automatically when both provider
responses have been combined. Project transcript artifacts retain both raw
provider runs and deterministic speaker-assignment patches for provenance, but
the displayed words stay purely Deepgram.

Best Quality requires a signed-in account and routes both transcription requests
through hosted credits; Kie.ai is not part of
this pipeline. The live header shows Deepgram, OpenAI, and speaker application as
three compact stages. One abort controller owns the complete run and is
forwarded to the hosted Cloudflare requests. Cancelling
restores the pre-run transcript/artifact snapshot and prevents late responses
from overwriting a newer run.
