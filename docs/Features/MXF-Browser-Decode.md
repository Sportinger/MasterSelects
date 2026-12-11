# MXF browser decode

For developers and agents. User docs: [Superwhites](./Color-Controls.md#the-top-of-the-tab). MXF decoding is built, but off on masterselects.com.

**Switch:** the engine flag `mxfBrowserDecode` in `src/engine/featureFlags.ts`, default `import.meta.env.DEV`: on in the dev server, off in production builds. Import and metadata refresh read it (`mediaInfoHelpers.ts`, `mediaTypeHelpers.ts`, `mp4MetadataHelper.ts`); with it off, an `.mxf` file is not recognised as MXF and gets no `mxf:*` codec id. `window.__ENGINE_FLAGS__.mxfBrowserDecode = true` turns it on at runtime for a test.

**Goal:** import, preview, scrub and export MXF files entirely in the browser, through the same `RuntimeFrameProvider` boundary as ProRes (TurboRes), HAP and HEVC. No server, no Native Helper.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 200" role="img" aria-labelledby="mxf-arch-title">
<title id="mxf-arch-title">An MXF file is demuxed in TypeScript with range reads; each picture essence goes to its decoder: ProRes to TurboRes, H.264 to WebCodecs, DNxHD/DNxHR and MPEG-2 to the LGPL libavcodec WASM workers; frame-wrapped PCM goes to the WAV audio proxy worker.</title>
<rect class="docs-diagram-clip" x="10" y="70" width="170" height="60" rx="6" />
<text x="95" y="95" text-anchor="middle">MXF demux (TS)</text>
<text x="95" y="113" text-anchor="middle">range reads on File</text>
<rect class="docs-diagram-lane" x="300" y="10" width="200" height="36" rx="4" />
<text x="400" y="33" text-anchor="middle">ProRes → TurboRes</text>
<rect class="docs-diagram-lane" x="300" y="56" width="200" height="36" rx="4" />
<text x="400" y="79" text-anchor="middle">H.264 → WebCodecs</text>
<rect class="docs-diagram-lane" x="300" y="102" width="200" height="36" rx="4" />
<text x="400" y="125" text-anchor="middle">DNx / MPEG-2 → libavcodec</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="300" y="152" width="200" height="36" rx="4" />
<text x="400" y="175" text-anchor="middle">PCM → WAV proxy worker</text>
<rect class="docs-diagram-clip" x="580" y="56" width="170" height="82" rx="6" />
<text x="665" y="90" text-anchor="middle">RuntimeFrameProvider</text>
<text x="665" y="110" text-anchor="middle">preview, export, proxy</text>
<path d="M180 92 L296 28" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M180 97 L296 74" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M180 103 L296 120" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M180 108 L296 170" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M500 28 L576 80" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M500 74 L576 92" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M500 120 L576 108" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>One demuxer, one decoder per essence, one provider contract for every consumer.</figcaption>
</figure>

- **Demux in TypeScript.** `src/services/mediaMetadata/mxf/` reads partitions, the Random Index Pack, the primer pack, header-metadata sets and index table segments with range reads on the `File`. Import metadata never loads WASM.
- **Decode per essence.** WebCodecs where the browser decodes the essence (H.264); ProRes in MXF goes to TurboRes; DNxHD/DNxHR and MPEG-2 use a separate, pure-LGPL libavcodec WASM build (`tools/libavcodec-wasm/`, not `@ffmpeg/core`). Parallelism comes from several workers, not pthreads.
- **Long GOP.** `MxfGopFrameProvider` decodes from the previous key frame in stored order, reorders by timestamp, keeps up to five decoded frames ready and continues forward without a reset (playback, export, proxy). Decoders plug in as `GopDecoder`: WebCodecs for H.264, a streaming libavcodec worker for MPEG-2. Reverse playback restarts at the key frame for each frame (slow at 4K).
- **Reads.** Every `File` slice read costs several milliseconds. Random access reads one content package; sequential access (playback, export, GOP decoding) reads runs of up to 24 consecutive packages or 12 MB in one request and prefetches the next run halfway through (`MxfPacketSource.ts`).
- **Decoder surfaces.** Chrome's hardware H.264 decoder has about ten output surfaces at 4K, keeps several as references, and a surface stays pinned while any clone of its frame lives. Long-GOP providers therefore declare `frameCacheLimit = 0`: the source runtime hands out the current frame without caching clones (12 cached clones stalled 4K XAVC-L playback at about 7 fps).
- **Playback start.** Codec-provider sources skip the `<video>` element warm-up, which cannot open MXF.
- **Nested and transition compositions.** The composition renderer (nested compositions, multicam angles) binds codec-provider clips (MXF, HAP, DXV, TurboRes, HEVC) to the same decoder runtime as the timeline. Codec clips inside nested and transition compositions (a crossfade between two MXF shots) get their decoder from the video sync, like top-level clips: started in the shared preview session the nested layer builder reads, advanced during playback and sought exactly while paused (`videoSyncNestedCodecProvider.ts`). An undecodable essence is logged as `Composition video cannot be decoded`. Nested clips are restored with a data-only source; codec-provider media (HAP, ProRes, HEVC, MXF) gets its media runtime bound there, as a top-level clip does when it is added (`nestedComposition/nestedCodecRuntimeBinding.ts`), so the nested sync decides by codec even when the clip owns a `<video>` element. If no decoder can start, the clip logs `Nested clip "<name>" has no decoder for its codec and stays empty` once (`VideoSyncNested`) instead of staying silently black. The nested layer collector lets such a clip's decoder win over its HTML element as the top-level collector does (`forceRuntimeFramePreview`, `nestedComp/htmlVideoPreview.ts`): before, the decoder ran and held frames, but the nested preview took the element that cannot decode the codec and dropped the layer, so HAP, ProRes and HEVC stayed black or frozen inside a nested composition while the same composition opened by itself showed them (live test 3.8.9).
- **Codec provider backends.** Every backend is a descriptor in `src/services/mediaRuntime/codec/codecProviderDescriptors.ts` on top of `CodecFrameProviderBase` (latest-wins queue, epochs, prefetch, exact seek). Playback, thumbnails, proxy and export read the descriptor instead of branching on backend names.

### Codec ids

MXF picture essence gets namespaced `videoCodecId` values, so an MP4 `avc1` never routes into the MXF path. ProRes keeps its real FourCC (`apch`, …) and with it the TurboRes backend.

| Essence | `videoCodecId` | Decode path | State |
|---|---|---|---|
| ProRes (RDD 44) | `apco` … `ap4x` | TurboRes via `MxfPacketSource` | preview, scrub, thumbnails |
| DNxHD / DNxHR | `mxf:dnxhd` | libavcodec pool (`mxf-libav`) | wired |
| IMX / D-10 (MPEG-2 4:2:2 Intra) | `mxf:mpeg2-intra` | libavcodec pool, VBI cropped | wired, deinterlaced |
| XDCAM HD422 (MPEG-2 Long GOP) | `mxf:mpeg2-lgop` | one stateful libavcodec worker | wired, deinterlaced |
| XAVC-I / AVC-Intra | `mxf:avc-intra` | WebCodecs (`mxf-avc`) | wired |
| XAVC Long GOP | `mxf:avc-lgop` | WebCodecs from previous key frame | wired; a 38-min Sony XAVC 4K file parses |
| JPEG 2000, unknown | `mxf:unsupported:<reason>` | – | reported as not supported |

### Interlaced essence

Frames the libavcodec decoder flags as interlaced (IMX/D-10, XDCAM HD422 1080i) are blend-deinterlaced in the decode worker, `(above + 2·line + below) / 4` per plane, always on. Missing: a per-clip switch, field-rate bob or yadif on the GPU, interlaced H.264 through WebCodecs, interlaced ProRes.

### Data levels (superwhites)

Camera MXF files are flagged as video range (16–235) but often record highlights up to 255, such as a spot-lit face on stage. Decoded as video range, those superwhites clip to white and no grade brings the detail back. The Color tab's **Superwhites** switch (`ColorDataLevelsToggle.tsx`) sets `MediaFile.dataLevels = 'full'` for the clip's source file: the MXF H.264 decoder gets a full-range colour space in its `VideoDecoderConfig`, and because Chrome lets the stream's own range flag win, the decode worker also copies each frame into a new `VideoFrame` labelled full range (`mxf/fullRangeFrame.ts`, about 8 ms per 4K frame in the worker); the libavcodec worker labels its frames full range directly. Code values 16–255 then stay in the picture: blacks sit slightly above 0, legal white at about 92 %, and a grade sets the final levels. The setting is per file, applies to every clip of it and to the export, is saved with the project and re-creates the file's decoders on change, also on undo and redo. Only the H.264, DNxHD and MPEG-2 essences of MXF take the override; other formats, ProRes in MXF included, keep their flagged range, the switch is hidden for them and the command logs a warning (`src/services/mediaRuntime/mediaDataLevels.ts`, `supportsDataLevelsOverride`). Like all of MXF, the switch appears only with the flag on. Timeline thumbnails use the flagged range.

### Audio

Frame-wrapped PCM (SMPTE 382 BWF/AES3 sound elements, such as Sony's four mono tracks) is streamed edit unit by edit unit into the 16-bit WAV audio proxy (`mxfPcmWav.ts`) inside `src/workers/mxfAudioProxyWorker.ts`: 48 reads in flight, no main-thread work, no background-tab timer throttling. Index slices locate the sound elements after the picture, so each edit unit costs one small read. An 83-minute 4K file gives a WAV of about 960 MB. D-10 (IMX) AES3 elements (4-byte header, 8 channel slots, 24-bit audio in bits 4–27) are read the same way.

Extraction runs only for media whose audio is on the timeline (`codecSourceAudioProxy.ts`): adding a clip or starting its interactive provider requests it, also for clips restored with a project; after a 5-second grace period it starts only if an audio clip still uses the media, once per session. Picture-only camera clips never start one. Mapping: A1 → left, A2 → right; a single mono track is doubled, a stereo track used as is. Playback, scrubbing and export use the regular audio-proxy path. Missing: clip-wrapped (OP-Atom) audio files, choosing other track pairs.

Long sources never become a whole-file decoded `AudioBuffer` (the scrub and varispeed buffer): sources over about 20 minutes, MXF originals and originals over 512 MB play through the proxy element instead, because reading the original into memory runs out of memory.

### Metadata

Read from the header metadata of the file source package: visible and stored size (1088-line and D-10 VBI storage are reported as coded size), edit rate, duration in edit units, frame layout and field dominance, bit depth, chroma subsampling, aspect ratio (as pixel aspect ratio), AVC profile and level, audio tracks (channels, sample rate, bit depth, AES3-in-picture for D-10), start timecode, and whether the index marks every edit unit as a key frame (Intra or Long GOP).

### libavcodec WASM

`public/wasm/libavcodec/` ships the LGPL builds (about 2.4 MB each, single-thread and threaded, replaceable; see its `SOURCE.md`). The decoder runs in `src/workers/libavDecodeWorker.ts`, which builds `I422`, `I420` and `I422P10` `VideoFrame`s in the worker and transfers them. `MxfLibavFrameProvider` uses one to four workers depending on policy and frame size and decodes upcoming frames in parallel during forward playback. Thumbnail consumers get 8-bit output. DNxHR HQ decodes at about 75 fps per worker at 1080p and about 20 fps at 4K. The same worker serves [HEVC](./HEVC-Decoding.md).

## Key files

| File | Role |
|---|---|
| `src/services/mediaMetadata/mxf/` | demux and metadata |
| `src/services/mediaRuntime/mxf/` | packet source, providers, GOP engine, PCM to WAV, full-range frames |
| `src/services/mediaRuntime/providerSelection.ts` | codec id → backend |
| `src/services/mediaRuntime/codec/codecProviderDescriptors.ts` | backend descriptors |
| `src/services/mediaRuntime/codecSourceAudioProxy.ts` | when WAV extraction starts |
| `src/services/layerBuilder/videoSyncNestedCodecProvider.ts` | codec clips in nested compositions |
| `src/services/mediaRuntime/mediaDataLevels.ts` | superwhites per file |
| `src/workers/libavDecodeWorker.ts`, `src/workers/mxfAudioProxyWorker.ts` | decode and audio workers |
| `tools/libavcodec-wasm/`, `tools/mxf-fixtures/` | WASM build, fixture generator |

## Contracts and invariants

- With `mxfBrowserDecode` off, import gives no file an `mxf:*` codec id, so nothing reaches the MXF providers. Provider selection itself does not check the flag.
- Until a codec's decoder exists, its plan is `{ backend: 'unsupported', reason: 'mxf-decoder-unavailable' }`, so the editor reports it instead of showing a black `<video>` element.
- Long-GOP providers never cache frame clones (`frameCacheLimit = 0`).
- Import metadata never loads WASM; WAV extraction never runs on the main thread.
- MXF originals are never read whole into memory.
- Data levels are a property of the source file, not of a clip.

## Tests

- `tools/mxf-fixtures/generate.sh small` writes 256×128 fixtures with ffprobe golden JSON to `tests/fixtures/mxf/`; `bench` writes 1080p and 4K files (set `MXF_OUT` to keep them out of the repo).
- `tests/unit/mxfMetadata.test.ts` compares the parser with the ffprobe goldens; `mxfPacketSource.test.ts`, `mxfGopFrameProvider.test.ts`, `mediaDataLevels.test.ts`, `libavFullRangePixelFormat.test.ts`, `libavWorkerFailures.test.ts` cover reads, long GOP, data levels and the worker.
- `tools/libavcodec-wasm/bench.mjs` measures WASM decode fps per worker.

## Debugging

`getStats.codecProviders` lists every admitted codec provider with its debug info: decode latency, prefetched and discarded frames and, for long GOP, `readyHits`, `stalls`, `decoderResets`, `restartReasons` with the `recentRestarts` context, `readWaitAvgMs` / `readWaitMaxMs` and `runReads` / `singleReads`.
