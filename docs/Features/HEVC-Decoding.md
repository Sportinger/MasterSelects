# H.265 / HEVC decoding

For developers and agents. User docs: [Bring files in](./Media-Import.md) · [When an export goes wrong: Linux](./Export-Problems.md#linux-h265-and-aac).

MP4 and MOV sources tagged `hvc1` or `hev1` play everywhere in the editor, also where the browser cannot decode H.265 (Chrome on Linux, among others). The editor asks the browser first and falls back to FFmpeg's HEVC decoder compiled to WebAssembly, on several CPU cores. Nothing is uploaded, converted or switched on by the user.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 170" role="img" aria-labelledby="hevc-select-title">
<title id="hevc-select-title">Decoder selection for an H.265 clip: the packet index reads the decoder configuration; if WebCodecs supports it and delivers a first frame, the browser decoder runs; otherwise, or after a later decode error, the libavcodec WASM worker decodes with frame threads.</title>
<rect class="docs-diagram-clip" x="10" y="55" width="150" height="60" rx="6" />
<text x="85" y="80" text-anchor="middle">MP4 packet index</text>
<text x="85" y="98" text-anchor="middle">hvcC, timing</text>
<rect class="docs-diagram-clip" x="220" y="55" width="170" height="60" rx="6" />
<text x="305" y="80" text-anchor="middle">WebCodecs supported</text>
<text x="305" y="98" text-anchor="middle">+ first frame?</text>
<rect class="docs-diagram-clip" x="470" y="10" width="280" height="50" rx="6" />
<text x="610" y="40" text-anchor="middle">yes: browser decoder (webcodecs)</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="470" y="110" width="280" height="50" rx="6" />
<text x="610" y="132" text-anchor="middle">no / later error: libavcodec WASM</text>
<text x="610" y="150" text-anchor="middle">worker, up to 12 frame threads</text>
<path d="M160 85 L216 85" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M390 75 L466 38" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M390 95 L466 132" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M610 60 L610 106" stroke="currentColor" stroke-width="1.5" fill="none" stroke-dasharray="4 3" />
</svg>
<figcaption>The decision follows the real codec configuration and a real first frame, not the operating system.</figcaption>
</figure>

**Selection** (`src/services/mediaRuntime/hevc/`):

1. `HevcPacketSource` reads the decoder configuration and packet timing without loading the whole file into memory.
2. WebCodecs is asked whether that configuration is supported, then must deliver a decoded first frame.
3. When it is unsupported, configuration fails, decoding errors or no frame arrives within the bounded wait, the `hevc` provider switches to FFmpeg's HEVC decoder in the shared libavcodec worker. Later native failures take the same fallback.

The WASM binary is fetched only for software decoding. Decoding stays off the main thread. Main and Main10 4:2:0 are supported, 8-bit full-range video (iPhone screen recordings) keeps its range; other pixel formats report an error. No proxies are made automatically.

**Frame threads.** The software decoder uses FFmpeg frame threads: several pictures decode at once, each on its own core. Thread caps per session (`libavThreads.ts`): playback and RAM preview 8, export 12, thumbnails and other background reads 4. One core stays free for the page; background sessions share at most half of the remaining cores; a watched clip still gets 2 threads when all cores are busy; a machine with 2 cores stays single-threaded. Threads need `SharedArrayBuffer`, so the page must be cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`, in `public/_headers` and `vite.config.ts`). Without isolation the single-thread build runs and the reason is logged.

Measured in Chrome on Linux, 12-core laptop, through the editor's worker (x265 clips, two runs each):

| Threads | 2160×3840, 30 fps, 40 Mbit/s | 1920×1080, 50 fps, 15 Mbit/s |
|---|---|---|
| 1 | 12–13 fps | 41 fps |
| 4 | 25–32 fps | – |
| 8 | 55–58 fps | 123–127 fps |
| 12 | 53–67 fps | – |

4K30 plays in real time from about 4 threads. Memory per 4K session: about 130 MB single-threaded, 330 MB with 8 threads, 480 MB with 12. A decoder with N frame threads releases a picture only after N − 1 more packets, so the GOP engine feeds that many packets past the requested frame and drains them at the end of the clip. A seek into the middle of a 26-frame 4K GOP takes 0.7 s with 8 threads, 2.4 s with one.

**Slower than real time.** Software decoding can still be slower than the source rate (high bit rates, 8K, few cores; single-threaded 1080p50 runs at about 36 fps). `GopDecodeEngine` measures the cost per frame of its restarts. When it is slower than real time and a playback request would restart behind the playhead, it jumps ahead to the next key frame (`playbackJumps`) and holds that picture until the playhead reaches it (`playbackHolds`). Seeks, scrubbing and export stay frame exact. The playback health monitor does not purge a decoder that still advances this way: its pause plus exact seek would cost another GOP. On a 100-minute 1080p50 clip this gives about 12 preview updates per second without purges.

**Open GOP.** x265 and FFmpeg write open GOPs: a few pictures stored after a key frame are shown before it and need the previous GOP. A decoder started at that key frame skips them, so without help a seek to one of these frames (4 of every 30 in a typical x265 file) would fail with "frame was not produced". The packet index decodes such a leading picture from the key frame before its own. Pictures the decoder skips after a restart are not waited for (`skippedOutputs`).

**Consumers.** The provider handles H.265 only; H.264 keeps HTML playback. One provider serves the Source Monitor (with audio, seeking and rotation), muted Media hover playback, timeline playback and scrubbing (also reversed and non-monotonic requests), media and timeline thumbnails, explicit proxy generation, FAST and precise export, and temporal readers through `SourceFrameService`. Thumbnails land on the key frame of each GOP, at most 600 per source (`codec/gopThumbnails.ts`).

**Linux notice.** On Linux a banner names the clip decoded in software and on how many CPU threads, once per browser, and fades after 15 seconds; later project opens only log it (`linuxCodecNoticePolicy.ts`; the 15 seconds are `PASSIVE_NOTICE_MS` in `linuxCodecNotices.ts`, both in `src/services/codecNotices/`).

## Key files

| File | Role |
|---|---|
| `src/services/mediaRuntime/hevc/` | packet index, native and WASM adapters, adaptive provider |
| `src/services/mediaRuntime/codec/GopDecodeEngine.ts` | shared GOP engine, also used by MXF |
| `src/services/mediaRuntime/codec/LibavWorker.ts` | worker ownership, error propagation |
| `src/services/mediaRuntime/codec/libavThreads.ts` | thread budget, threaded-build check |
| `src/workers/libavDecodeWorker.ts` | loads `libavcodec-mt` or `libavcodec` |
| `tools/libavcodec-wasm/` | reproducible FFmpeg n7.1.1 / emsdk 3.1.50 build; `VARIANT=mt` for threads |
| `public/wasm/libavcodec/SOURCE.md` | provenance, licence, rebuild steps, checksums |

## Contracts and invariants

- The decoder is chosen from the actual configuration plus a real first frame, never from the platform. Where Chrome on Linux can decode H.265 in hardware (VA-API on the GPU Chrome renders on, typically Intel or AMD with Mesa), it is used automatically.
- The MP4 timestamp index keeps variable frame intervals and maps presentation order separately from decode order. Decoder sessions keep their GOP state across nearby forward requests.
- Output frames, workers, packet readers and failure caches live in runtime owners, never in project data.
- Canvas consumers apply the container rotation; GPU playback and export receive the source rotation separately.
- A consumer that asks for the next frame the moment one arrives (export) does not force an early drain, and a request during the end-of-clip drain (loop from the last frame) is served.
- When neither decoder produces a picture (a damaged or incomplete GOP), the provider shows the nearest decodable one, logs a warning with the frame number and counts it in `substitutedFrames`; an export lists it in its diagnostics. Any other decoder failure stops the export. A seek before the first or after the last picture holds that picture.
- Threads are returned when a session closes.

## Tests

Unit: `tests/unit/hevcFrameProvider.test.ts`, `hevcPacketSource.test.ts`, `libavThreads.test.ts`, `gopDecodePipelineDepth.test.ts`, `codecExactSeekBoundaries.test.ts`, `libavFullRangePixelFormat.test.ts`, `linuxCodecNotices.test.tsx`. Together with the shared codec tests they cover the thread budget, engine look-ahead with 7 and 11 held packets, a tight request loop over 8 GOPs, a seek during the end-of-clip drain, skipped pictures, open-GOP key-frame choice, worker thread reporting, the banner text, capability and failure fallback, worker disposal, VFR and reordering, orientation, Source Monitor, thumbnails, proxies, temporal frames and the shared MXF and renderer paths.

Live checks in Chrome 156 on Linux (NVIDIA, Vulkan, no native HEVC):

- A 2160×3840 30 fps x265 clip plays 2 s in 2.02 s wall time; the provider reports `wasm-worker` with 8 threads and no playback jumps.
- A cold seek to an open-GOP leading picture returns the right frame (compared with FFmpeg's decode of it and its neighbours).
- Two Pixel 4K portrait clips and a Main10 fixture render in the Source Monitor; portrait orientation holds on the timeline; FAST and precise 3-second exports give H.264 with non-silent audio; exact seeks at 0, 2, 9, 1 and 13.8 s match the packet timestamps.

Native success and failure paths are unit-tested; other operating systems have not been tested live.

## Debugging

- `Logger.enable('HEVC')` logs selection and failures.
- Provider diagnostics: `hwAccel` (`webcodecs` or `wasm-worker`), `wasmThreads` and `wasmThreadNote` (threads in use and why not more), codec string, fallback reason, packet and seek statistics, decode latency, `playbackJumps`, `playbackHolds`, `skippedOutputs`, `substitutedFrames`. `getStats` shows the playback counters.
- The Source Monitor shows load and failure state instead of a silent black frame.

**Hardware decoding in Chrome on Linux.** Chrome decodes H.265 only through VA-API, and only when the VA-API driver belongs to the GPU Chrome renders on. Tested on 2026-11-22 with Chrome 156 on a laptop with AMD Radeon 890M and NVIDIA RTX 5080 (Chrome renders on NVIDIA through Vulkan):

| Setup | Result |
|---|---|
| Default | no VA-API device: Chrome skips the NVIDIA node and looks no further; H.265 unsupported |
| `--render-node-override=/dev/dri/renderD129 --enable-features=VaapiIgnoreDriverChecks` | reported up to 8192×4352, but pictures arrive scrambled and the GPU process crashes |
| `nvidia-vaapi-driver` 0.0.14 / 0.0.18 with `VaapiOnNvidiaGPUs`, Vulkan | reported; the first decode fails, GPU process restarts (0.0.18: `vaExportSurfaceHandle failed`) |
| `nvidia-vaapi-driver` 0.0.18 with `--use-angle=gl` on X11 | decodes, every picture black |
