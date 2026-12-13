# Proxies: inside

For developers and agents. User docs: [Proxies](./Proxy-System.md).

## Architecture

A proxy is a JPEG sequence of the source at up to 30 fps and up to 1280 px wide, written into the open project folder. One pass over the source decodes every frame once: the frames feed the JPEG encoders and, in the same pass, the scene-cut detector.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 220" role="img" aria-labelledby="proxy-pass-title">
<title id="proxy-pass-title">One proxy pass: the source file is demuxed and decoded once; each decoded frame goes to the JPEG encoder pool and to the scene-cut detector; the encoders write pack files and an index into the project folder, the detector writes the cut list onto the media item.</title>
<rect class="docs-diagram-clip" x="10" y="80" width="110" height="56" rx="6" />
<text x="65" y="104" text-anchor="middle">Source file</text>
<text x="65" y="122" text-anchor="middle">MP4 / MOV</text>
<rect class="docs-diagram-clip" x="160" y="80" width="130" height="56" rx="6" />
<text x="225" y="104" text-anchor="middle">Demux +</text>
<text x="225" y="122" text-anchor="middle">VideoDecoder</text>
<rect class="docs-diagram-clip" x="350" y="20" width="160" height="56" rx="6" />
<text x="430" y="44" text-anchor="middle">JPEG encoders</text>
<text x="430" y="62" text-anchor="middle">≤ 1280 px, 0.82</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="350" y="140" width="160" height="56" rx="6" />
<text x="430" y="164" text-anchor="middle">Scene-cut detector</text>
<text x="430" y="182" text-anchor="middle">every frame, 160 × 90</text>
<rect class="docs-diagram-clip" x="570" y="20" width="180" height="56" rx="6" />
<text x="660" y="44" text-anchor="middle">Proxy/&lt;key&gt;/</text>
<text x="660" y="62" text-anchor="middle">frames_*.pack + index</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="570" y="140" width="180" height="56" rx="6" />
<text x="660" y="164" text-anchor="middle">sceneCutAnalysis</text>
<text x="660" y="182" text-anchor="middle">on the media item</text>
<path d="M120 108 L156 108" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M290 100 L346 54" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M290 116 L346 162" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M510 48 L566 48" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M510 168 L566 168" stroke="currentColor" stroke-width="1.5" fill="none" />
<text x="318" y="70" text-anchor="middle" class="docs-diagram-muted">≤ 30 fps</text>
<text x="318" y="160" text-anchor="middle" class="docs-diagram-muted">all frames</text>
</svg>
<figcaption>One decode pass feeds both the proxy frames (thinned to at most 30 fps) and the scene-cut detector (every source frame).</figcaption>
</figure>

### Generation

`ProxyGeneratorWebCodecs` (`src/services/proxyGenerator.ts`) runs the pass:

1. MP4Box parses the source. The codec configuration comes from the sample entry (`avcC`, `hvcC`, `vpcC` or `av1C`) and is passed to a WebCodecs `VideoDecoder`. `findSupportedVideoDecoderConfig` (`src/engine/webcodecs/videoDecoderSupport.ts`) asks for the preferred acceleration first and then the others, so a browser without a hardware decoder decodes in software; the proxy generator then reports `softwareDecode`, which raises the Linux notice `video-software-decode`.
2. Samples are decoded in batches of 30. Frames are thinned to the proxy frame rate: the source rate, at most 30 fps (`getExpectedProxyFps`).
3. With Dedicated Workers available, each kept `VideoFrame` is transferred to a pool of encode workers (`src/workers/proxyFrameEncodeWorker.ts`): up to 8, leaving 2 hardware threads free. Otherwise a main-thread pool of 8 `OffscreenCanvas` slots does the work. Each slot scales the frame to at most 1280 px wide and encodes JPEG at quality 0.82.
4. Backpressure pauses decoding when more than 64 frames wait for the encoders (`MAX_PENDING_ENCODE_FRAMES`) and resumes at 32 (`BACKPRESSURE_TARGET_FRAMES`).
5. Frames are appended to pack files in the project folder (see [Storage](#storage)).
6. When a source is not something WebCodecs can decode directly (ProRes, HAP, MXF essence), `turboResProxyStrategy.ts` decodes through the codec runtime provider instead and draws each frame with `drawCodecFrame`; scene cuts are analysed in the same loop.

All constants live in `src/services/proxyGeneration/constants.ts`.

### Queue

`proxySlice` (`src/stores/mediaStore/slices/proxySlice.ts`) runs one generation at a time (`currentlyGeneratingProxyId`). `startProxyGenerationQueue` picks the next video that has a file, no active external proxy, is not in `error` and is not complete. It is called when proxy mode is switched on, when an import finishes while proxy mode is on (`placeholderLifecycle.ts`), after a scene-cut job ends and from `useAutoFeatures`. The timeline button shows `Generating i/n`: i is the position of the current video among all project videos with a file, n their count, finished ones included.

- **Completeness:** a proxy is ready when its frame index holds at least 98 % of the expected indices (`isProxyFrameCountComplete`). `mp4-all-intra` proxies from older projects never count as complete.
- **Resume:** without `force`, existing frame indices are read from disk and only missing frames are encoded. With `force` (Regenerate on a ready proxy) the folder is deleted first and the scene cuts are scanned again.
- **Open project required:** without one, generation is refused with "Proxies are stored with the project. Create or open a project first." (`announceEditRejection`).
- **External proxies:** a media item whose active source is a linked proxy (`isExternalProxySourceActive`) is skipped, so no proxy is made from a proxy.
- **Job writes:** status, progress and results go through `runEditorBackgroundWrite`: each is its own background revision, never an undo step, never part of an open user or agent transaction.

### Storage

`ProxyStorageService` (`src/services/project/domains/ProxyStorageService.ts`) writes into the project handle. In a packaged project (`src/services/project/core/projectPackage.ts`) the folders below sit in `<Project> Media/.masterselects-cache/`; older projects keep them at the top of the project folder.

| Path | Content |
|---|---|
| `Proxy/<key>/frames_0000.pack`, `frames_0001.pack`, … | JPEG frames back to back |
| `Proxy/<key>/frames.index.json` | frame index → pack, offset, size, MIME type |
| `Audio Proxies/<key>.wav` | the sound proxy |

Files up to 2 MiB use SHA-256 over all bytes and the size. Up to 8 MiB the key uses the full SHA-256 with a `full-` prefix. Larger imports get a sampled fingerprint and a unique suffix for each import or replacement. The suffix stays stable when the project reopens. A missing fingerprint falls back to the media ID.

For older files over 2 MiB or of unknown size, the original prefix hash can only help locate the file. The editor scopes the cache to the media ID and ignores the old ready flags. It leaves the old files on disk. Older projects are still read: single `frame_000000.jpg` / `.webp` files, and `Proxy/<key>/audio.wav` or `audio.m4a`. Image proxy frames are written only through the File System Access project handle; the Native Helper project backend stores audio proxies but no image frames.

### Playback

`proxyFrameCache` (`src/services/proxyFrameCache.ts`, helpers in `src/services/proxyFrame/`) loads JPEG blobs on demand and keeps decoded `HTMLImageElement`s for scrubbing: up to 900 frames, a preload window of 90 frames around the scrub position, 16 loads in parallel. Exact frames are cached; nearest and held frames bridge the gap while a requested frame loads. A missing frame falls back to the original source. The ruler shows the cached proxy ranges while proxy mode is on.

Where proxies replace the original:

- **Top-level clips** (`layerBuilderVideoLayers.ts`): proxy image layers while the playhead or a clip is dragged.
- **Layer sync** (`layerSyncProxyFrames.ts`): ready proxies, and generating ones up to the frame already written.
- **HTML clip sync** (`videoSyncHtmlClipCoordinator.ts`): only while paused in an interactive preview; the video element is paused.
- **Nested compositions** (`layerBuilderNestedVideoSource.ts`, `compositionRender/layerEvaluation.ts`).

Switching proxy mode on mutes and pauses every clip's video element; a proxy that becomes ready while the mode is on does the same for its clips. `proxyEnabled` is saved in the project's UI state.

### Audio proxies

After the frames are done, the sound is extracted in the background. It decodes through the shared audio decode chain (browser `decodeAudioData`, then container/WebCodecs, then FFmpeg WASM; see [Audio processing: inside](./Audio-Processing-Internals.md)), so codecs the browser cannot play still get a WAV. A forced regeneration ignores a remembered decode failure. An audio proxy is ready once its WAV write succeeds or its temporary URL exists; a failed write reports an error and allows a fresh attempt. Failures never fail the picture proxy.

Scrub audio (`src/services/proxyFrame/scrubAudio*.ts`) plays pitch-stable short grains from the decoded buffer with little overlap; a fast jump fades the older grains out first. The decoded-buffer cache holds up to 16 entries and 1.5 GB. Switching compositions keeps cached proxy audio; the timeline releases only its own temporary URLs.

### Premiere-linked proxies

A Premiere import can attach an external proxy to an original. It is a selectable source of the same media item (**Media Source**: Auto, Original, Linked Proxy, **Link proxy file…**), separate from the generated JPEG proxies. **Auto** prefers an available original. Runtime handles stay outside project data; the source descriptions and the selected mode are saved. A lower-resolution proxy keeps the original's logical size in the composition, as Premiere scales it. ProRes linked proxies (`apco`, `apcs`, `apcn`, `apch`) use TurboRes for preview and thumbnails when the browser cannot decode them. Source thumbnails are versioned in the persistent thumbnail cache and invalidated only when a source is changed or relinked.

### Warm-up

The phone library's **Warm up playback** (`collectTimelineProxyWarmupVideos` in `src/services/timeline/timelineProxyCacheRuntime.ts`, `startProxyCachePreload` in `src/stores/timeline/proxyCacheSlice.ts`) seeks each timeline video, nested compositions included, in 0.5 s steps to warm the browser's decode and cache state. It makes no proxy frames.

## Scene-cut detector

Scene cuts are found from every decoded source frame, before the frames are thinned to the proxy rate, so a cut keeps the exact presentation timestamp and frame number of the first frame of the new shot, also for variable frame rates and 50/60 fps.

- **When:** during proxy generation when the media item has no current analysis or the proxy is forced, or on its own (**Regenerate → Scene Cuts**, the **Cuts** action, **Analyze all**) as a decode-only scan that leaves an existing proxy untouched (`sceneCutActions.ts`). Source-decoding jobs share one resource lock in **Analyze all**.
- **Scoring** (`sceneCutDetector.ts`): each frame is scaled to 160 × 90 and compared with the previous one by per-pixel Y/Cb/Cr difference, the share of clearly changed pixels, a global Y/Cb/Cr histogram distance, an edge-change ratio with one-pixel tolerance and a translation search up to 8 analysis pixels that compensates pans. The threshold adapts to the scores of the preceding 2 s, so ordinary subject motion stays below it while shot/reverse-shot cuts on a shared background still pass.
- **Flash guard:** a candidate waits one frame. An isolated flash that returns to the previous picture is dropped; an unconfirmed candidate on the last frame is not emitted.
- **Cache:** the result (`SceneCutAnalysis` in `src/types/sceneCutAnalysis.ts`) is stored on the `MediaFile` and saved with the project. It counts as current only with the same schema and detector version (`content-adaptive-160x90-v2`), the same 160 × 90 analysis size, decoded frames equal to expected frames and a matching size/last-modified fingerprint of the source (`isCurrentSceneCutAnalysis`). A scan with decode errors or samples skipped before the first keyframe is rejected as incomplete.
- **Threads:** with `Worker` and `OffscreenCanvas` and outside the Linux software-canvas policy (`prefersSoftwareTimelineCanvas`), frames are cloned into an analysis worker that owns its canvas; at most 8 frames wait before decoding pauses. On Linux and elsewhere a main-thread 2D canvas with `willReadFrequently: true` does the work. The canvas is always 160 × 90.
- **Progress** counts decoded source frames, not written JPEGs. Proxy state and scene-cut state are independent.

**Markers** (`timelineClipCanvasSceneCutPainter.ts`): dashed `#050505` lines whose width and dashes shrink as they get denser. Source timestamps map into the clip's current in/out range, live trim previews and reversed clips included; cuts outside the range and linked audio clips get none (`sceneCutRange.ts`). The worker canvas and the Linux main-thread fallback share the painter. Automatic splitting at cuts is not part of this feature.

## Key files

| File | Role |
|---|---|
| `src/services/proxyGenerator.ts` | the generation pass |
| `src/services/proxyGeneration/` | constants, decoder, encode workers, TurboRes strategy |
| `src/stores/mediaStore/slices/proxySlice.ts` | queue, status, audio proxies |
| `src/stores/mediaStore/slices/proxy/sceneCutActions.ts` | decode-only scene-cut scans |
| `src/services/project/domains/ProxyStorageService.ts` | pack files, index, WAV |
| `src/services/proxyFrameCache.ts`, `src/services/proxyFrame/` | frame cache, scrub audio |
| `src/services/sceneCutDetection/` | detector, worker client, range mapping |
| `src/components/timeline/utils/timelineClipCanvasSceneCutPainter.ts` | cut markers |

## Contracts and invariants

- One proxy generation at a time; the queue never retries an item in `error`.
- A proxy is never made from an active linked proxy.
- Proxy and scene-cut job writes are background revisions, never undo steps.
- The export layer builder (`src/engine/export/layerBuilder/`) reads no proxy frames.
- A scene-cut cache that is incomplete, of an older detector or of a changed source is never shown as current.
- `fileSystemService.pickProxyFolder` (**Set Proxy Folder...**) stores a directory handle that only feeds the **Show in Explorer → Proxy** entry (its label and message); generation always writes into the project folder, and `fileSystemService.saveProxyFrame` has no caller.
- `generateProxy` returns without queueing while another generation runs (it only logs "queuing").

## Tests

`tests/unit/proxyGenerator.test.ts`, `proxyCompleteness.test.ts`, `proxyFrameCache.test.ts`, `proxyFramePrewarm.test.ts`, `sourceProxyFrames.test.ts`, `sourceProxyDimensions.test.ts`, `externalProxyGenerationGuard.test.ts`, `turboResProxyStrategy.test.ts`, `timelineProxyCacheRuntime.test.ts`; sound: `audioProxyPersistence.test.ts`, `audioProxyFallbackDecode.test.ts`, `audioProxyProRes.test.ts`, `codecSourceAudioProxy.test.ts`; scene cuts: `sceneCutDetector.test.ts`, `timelineSceneCutMarkers.test.ts`, `AnalysisTabSceneCuts.test.tsx`.

## Debugging

- `Logger.enable('Proxy')` logs queueing, skips (external proxy, no project) and completion.
- A proxy stuck below ready: compare `proxyFrameCount` with `duration × proxyFps`; under 98 % it stays `generating` or `none`.
- On Linux, scene-cut analysis runs on the main thread by design ([Linux Mesa GPU](./Linux-Mesa-GPU.md)).
