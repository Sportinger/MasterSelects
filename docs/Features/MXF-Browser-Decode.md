# MXF Browser Decode

Status: **in development, behind the `mxfBrowserDecode` engine flag** — on in the dev server,
off in production builds (`window.__ENGINE_FLAGS__.mxfBrowserDecode` toggles it at runtime).

Goal: import, preview, scrub, and export MXF files entirely in the browser through the same
`RuntimeFrameProvider` boundary as ProRes (TurboRes) and HAP. No server, no native helper.

## Architecture

- **Demux in TypeScript.** `src/services/mediaMetadata/mxf/` reads partitions, the Random Index
  Pack, the primer pack, header-metadata sets and index table segments with range reads on the
  `File`. Import metadata never loads WASM.
- **Decode per essence.** WebCodecs first where the browser can decode the essence (H.264);
  ProRes in MXF goes to TurboRes; DNxHD/DNxHR and MPEG-2 use a separate, pure-LGPL libavcodec
  WASM build (`tools/libavcodec-wasm/`, not `@ffmpeg/core`). Parallelism comes from multiple
  workers, not pthreads.
- **Long GOP.** `MxfGopFrameProvider` decodes from the previous key frame in stored order, reorders
  by timestamp, keeps up to six upcoming frames and continues forward without a reset (playback,
  export, proxy). Decoders plug in as `GopDecoder`: WebCodecs for H.264, a streaming libavcodec
  worker for MPEG-2. Reverse playback restarts at the key frame for each frame (slow at 4K).
- **Reads.** Every `File` slice read carries a fixed browser cost of several milliseconds. Random
  access reads one content package; sequential access (playback, export, GOP decoding) reads runs
  of up to 24 consecutive packages / 12 MB in one request and prefetches the next run halfway through.
- **Decoder surfaces.** Chrome's hardware H.264 decoder has about ten output surfaces at 4K and the
  decoder keeps several as references; a surface stays pinned while any clone of its frame lives.
  Long-GOP providers therefore declare `frameCacheLimit = 0`, so the source runtime hands out the
  current frame without caching clones (12 cached clones stalled 4K XAVC-L playback at ~7 fps).
- **Playback start.** Codec-provider sources skip the `<video>` element warm-up; the element cannot
  open MXF and used to hold every play for the full one-second warm-up timeout.
- **Nested compositions.** The composition renderer (nested comps, multicam angles) binds
  codec-provider clips (MXF, HAP, TurboRes, HEVC) to the same decoder runtime as the timeline and
  renders that runtime source; it used to open them in a `<video>` element, which cannot load MXF,
  so nested MXF clips stayed black. An undecodable essence is logged as
  `Composition video cannot be decoded` instead of a generic load failure.
- **Codec clips inside nested and transition compositions** (for example a crossfade between two
  MXF shots) get their decoder from the video sync, like top-level clips: it is started in the same
  shared preview session the nested layer builder reads, advanced during playback and sought exactly
  while paused (`videoSyncNestedCodecProvider.ts`). The nested sync used to skip every clip without
  an HTML `<video>` element, so the transition showed nothing after a reload and, once its decoders
  existed, kept their last frame from another moment (the crossfade "jumped").
  Nested clips are restored with a data-only source; codec-provider media (HAP, ProRes, HEVC, MXF)
  gets its media runtime bound there, as a top-level clip does when it is added
  (`nestedComposition/nestedCodecRuntimeBinding.ts`). Without that binding a nested HAP clip was not
  provider-backed: no decoder started, the preview drew its lazy `<video>` element (which cannot open
  HAP, `MEDIA_ERR_SRC_NOT_SUPPORTED`) and stayed black, while export (which binds its own runtime)
  was correct. The nested sync then decides by codec, as the top level does, also when the clip owns
  such an element. If no decoder can start, the clip logs
  `Nested clip "<name>" has no decoder for its codec and stays empty` once (`VideoSyncNested`)
  instead of staying silently black (tests: `nestedCodecRuntimeBinding`, `addCompClipNestedRestore`,
  `videoSyncNestedHapPreview`).
- **Codec provider backends.** Every codec backend is a descriptor in
  `src/services/mediaRuntime/codec/codecProviderDescriptors.ts` on top of
  `CodecFrameProviderBase` (latest-wins queue, epochs, prefetch, exact seek). Playback, thumbnails,
  proxy and export read the descriptor instead of branching on backend names.

## Codec ids

MXF picture essence gets namespaced `videoCodecId` values so an MP4 `avc1` never routes into the
MXF path. ProRes keeps its real FourCC (`apch`, …) and therefore the TurboRes backend.

| Essence | `videoCodecId` | Decode path | Status |
|---|---|---|---|
| ProRes (RDD 44) | `apco`/`apcs`/`apcn`/`apch`/`ap4h`/`ap4x` | TurboRes via `MxfPacketSource` | ✓ preview, scrub, thumbnails |
| DNxHD / DNxHR | `mxf:dnxhd` | libavcodec WASM worker pool (`mxf-libav`) | ✓ decoder wired |
| IMX / D-10 (MPEG-2 4:2:2 Intra) | `mxf:mpeg2-intra` | libavcodec WASM worker pool (`mxf-libav`), VBI cropped | ✓ decoder wired; blend-deinterlaced |
| XDCAM HD422 (MPEG-2 Long GOP) | `mxf:mpeg2-lgop` | one stateful libavcodec worker via `MxfGopFrameProvider` | ✓ decoder wired; blend-deinterlaced |
| XAVC-I / AVC-Intra | `mxf:avc-intra` | WebCodecs (`mxf-avc` backend) | ✓ decoder wired |
| XAVC Long GOP | `mxf:avc-lgop` | WebCodecs, decode from previous key frame (`mxf-avc`) | ✓ decoder wired (verified parse of a 38-min Sony XAVC 4K file) |
| JPEG 2000, unknown | `mxf:unsupported:<reason>` | – | explicit "not supported" |

## Interlaced essence

Frames the libavcodec decoder flags as interlaced (IMX/D-10, XDCAM HD422 1080i) are
blend-deinterlaced in the decode worker ((above + 2·line + below) / 4 per plane), on by default
(plan D3). Not yet: per-clip switch, field-rate bob/yadif on the GPU, interlaced H.264 through
WebCodecs, interlaced ProRes.

## Data levels (superwhites)

Camera MXF files are flagged as video range (16-235) but often record highlights up to 255, for
example a spot-lit face on stage. Decoded as video range those superwhites clip to white, and no grade
can bring the detail back. The Color tab's **Superwhites** switch sets `MediaFile.dataLevels = 'full'`
for the clip's source file: the MXF H.264 decoder gets a full-range color space in its
`VideoDecoderConfig`, and because Chrome lets the stream's own range flag win over it, the decode worker
also copies each frame into a new `VideoFrame` labelled full range (`mxf/fullRangeFrame.ts`, about 8 ms
per 4K frame in the worker); the libavcodec worker labels its frames full range directly. Code values 16-255 then all stay inside the picture; blacks sit slightly above 0 and legal white at
about 92 %, so a grade (black point, highlights) sets the final levels. The setting is per file, applies
to every clip of it and to the export, persists with the project, and re-creates the file's decoders on
change (also on undo/redo). Other formats keep their flagged range; the switch is hidden for them and the
command logs a warning (`src/services/mediaRuntime/mediaDataLevels.ts`). Timeline thumbnails still use the
flagged range.

## Audio

Frame-wrapped PCM (SMPTE 382 BWF/AES3 sound elements, e.g. Sony's four mono tracks) is streamed
edit unit by edit unit into the 16-bit WAV audio proxy (`mxfPcmWav.ts`) inside
`src/workers/mxfAudioProxyWorker.ts` (48 reads in flight, no main-thread work, no background-tab
timer throttling); index slices locate the sound elements after the picture so each edit unit
costs one small read. An 83-minute 4K file yields a ~960 MB WAV. The extraction runs only for media
whose audio is on the timeline (`codecSourceAudioProxy.ts`): adding a clip or starting its
interactive provider requests it (also for clips restored with a project), and after a 5-second
grace period it starts only if an audio clip still uses the media, once per session. Camera clips
placed as picture only never start an extraction. Mapping v1: A1 → left,
A2 → right (a single mono track is doubled, a stereo track is used as is). Playback, scrubbing and
export use the regular audio-proxy path. D-10 (IMX) AES3 sound elements (4-byte header, 8 channel slots, 24-bit audio in bits 4–27)
are read the same way. Not yet: clip-wrapped (OP-Atom) audio files, choosing other track pairs.

Long sources never become a whole-file decoded `AudioBuffer` (scrub/varispeed buffer): sources over
~20 minutes, MXF originals and originals over 512 MB are skipped and play through the proxy element
instead. Reading the original MXF into memory for that buffer crashed the tab (Out of Memory).

## Diagnostics

`getStats.codecProviders` lists every admitted codec provider with its debug info: decode latency,
prefetched/discarded frames and, for long GOP, `readyHits`, `stalls`, `decoderResets`,
`restartReasons` with the `recentRestarts` context, `readWaitAvgMs`/`readWaitMaxMs` and
`runReads`/`singleReads`.

Until a codec's decoder exists, its plan is `{ backend: 'unsupported', reason:
'mxf-decoder-unavailable' }`, so the editor reports it instead of showing a black
`<video>` element.

## libavcodec WASM

`public/wasm/libavcodec/` ships the LGPL build (1.6 MB, replaceable, see its `SOURCE.md`); the
decoder runs in `src/workers/libavDecodeWorker.ts`, which builds `I422`/`I420`/`I422P10` VideoFrames
in the worker and transfers them. `MxfLibavFrameProvider` uses 1–4 workers depending on policy and
frame size and decodes upcoming frames in parallel during forward playback. Thumbnail consumers get
8-bit output. Measured decode rates are in the maintainer plan (DNxHR HQ: ~75 fps per worker at
1080p, ~20 fps at 4K).

## Metadata

Imported from the header metadata of the file source package: visible and stored size (1088-line
and D-10 VBI storage are reported as coded size), edit rate, duration in edit units, frame layout
and field dominance, bit depth, chroma subsampling, aspect ratio (as pixel aspect ratio), AVC
profile/level, audio tracks (channels, sample rate, bit depth, AES3-in-picture for D-10), start
timecode, and whether the index marks every edit unit as a key frame (Intra vs. Long GOP).

## Tests and fixtures

- `tools/mxf-fixtures/generate.sh small` writes 256×128 fixtures with ffprobe golden JSON to
  `tests/fixtures/mxf/`; `bench` writes 1080p/4K files (set `MXF_OUT` to keep them off the repo).
- `tests/unit/mxfMetadata.test.ts` compares the parser against the ffprobe goldens.
- `tools/libavcodec-wasm/bench.mjs` measures WASM decode fps per worker.
