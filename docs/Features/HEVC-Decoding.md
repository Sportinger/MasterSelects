# H.265 / HEVC decoding

MP4/MOV sources tagged `hvc1` or `hev1` use the shared `hevc` frame provider. The decision is based on the actual codec configuration, not the operating system. Linux/Chrome without HEVC support is one affected configuration; native availability also varies on other platforms.

## Decoder selection

1. Read MP4 decoder configuration and packet timing without loading the entire video into memory.
2. Ask WebCodecs whether that configuration is supported, then require an actual decoded first frame.
3. If unsupported, configuration fails, decoding errors, or no frame arrives within the bounded wait, use FFmpeg's HEVC decoder in the existing libavcodec WASM worker. Subsequent native decoding failures use the same fallback.

The WASM binary is fetched only for software decoding. No upload, external service, browser flags, or pre-conversion is required. Decode stays off the main thread. Main and Main10 4:2:0 output are supported, including 8-bit full-range video such as iPhone screen recordings, which keeps its full range; unsupported pixel formats report an error. This feature does not automatically create proxies. On Linux, a banner names the clip that is decoded in software and on how many CPU threads, once per browser, and fades out after 15 seconds; later project opens only log it ([Export: Linux H.265 and AAC](./Export-Problems.md#linux-h265-and-aac)).

## Software decoding on several CPU cores

The software decoder uses FFmpeg's frame threads: several pictures are decoded at the same time, each on its own core. Measured in Chrome on Linux on a 12-core laptop, decoded through the editor's own worker (two runs each, x265 test clips):

| Clip | 1 thread | 4 threads | 8 threads | 12 threads |
|---|---|---|---|---|
| 2160×3840, 30 fps, 40 Mbit/s | 12–13 fps | 25–32 fps | 55–58 fps | 53–67 fps |
| 1920×1080, 50 fps, 15 Mbit/s | 41 fps | | 123–127 fps | |

4K at 30 fps therefore plays in real time from about 4 threads up. Without frame threads it does not.

**How many threads a clip gets.** Playback and RAM preview use up to 8 threads, export up to 12, thumbnails and other background reads up to 4. One core stays free for the page. Background reads share at most half of the remaining cores, so thumbnails cannot take the cores playback needs. When all cores are in use, a clip you are watching still gets 2 threads. A machine with 2 cores stays single-threaded.

**When the threads are not available.** The threaded decoder needs `SharedArrayBuffer`, which browsers allow only on cross-origin isolated pages. The editor serves these headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`). Where they are missing, the single-thread decoder runs as before and the reason is logged (`HEVC` logger) and reported as `wasmThreadNote` in the provider diagnostics.

**Memory.** Each thread keeps its own pictures. A 4K session with 8 threads uses about 330 MB, with 12 threads about 480 MB, against 130 MB single-threaded.

**Latency.** A decoder with N frame threads releases a picture only after N − 1 further packets. The GOP engine therefore feeds that many packets past the requested frame and drains them at the end of the clip. A seek into the middle of a 4K GOP (26 frames) took 0.7 s with 8 threads against 2.4 s single-threaded.

## Playback slower than real time

Software decoding can still be slower than the source frame rate (single-threaded: 1080p50
HEVC at about 36 fps in WASM; high bit rates, 8K or few cores). The GOP engine measures the cost per frame of its restarts. When
it is slower than real time and a playback request would restart behind the playhead,
it jumps ahead to the next key frame instead (`playbackJumps` in `getStats`). The
provider holds that picture until the playhead reaches it (`playbackHolds`), then
decodes forward. Seeks, scrubbing and export stay frame exact. The playback health
monitor does not purge a decoder that still advances this way: its pause plus exact
seek cost another full GOP. Measured on a 100-minute 1080p50 HEVC clip: before, about
4 frames in 10 s and a black preview with three automatic purges; after, about 12 preview
updates per second without purges during playback.

## Open GOP and skipped pictures

x265 and FFmpeg write open GOPs by default: a few pictures are stored after a key frame but shown before it, and they need the GOP before. A decoder started at that key frame skips them. The packet index therefore decodes such a leading picture from the key frame before its own; previously a seek to one of these frames (4 of every 30 in a typical x265 file) failed with "frame was not produced".

Pictures the decoder skips after a restart are no longer waited for (`skippedOutputs` in the provider diagnostics). Before, each one held a place in the decode window and cost a 300 ms stall per packet, which made seeks in open-GOP files two to four times slower.

When neither the browser decoder nor the software decoder produces a picture (a damaged or incomplete GOP), the provider shows the nearest decodable one, logs a warning with the frame number and counts it in `substitutedFrames`; an export also lists it in its diagnostics. Any other decoder failure still stops the export. A seek before the first picture or after the last one holds that picture.

## Shared consumers

- Source monitor (including audio, seeking and rotation) and muted Media hover playback.
- Timeline playback and scrubbing, including reversed/non-monotonic source requests.
- Media thumbnails and timeline thumbnails. Like MXF, thumbnails land on the key frame of each GOP and at most 600 are decoded per source (`codec/gopThumbnails.ts`); an exact seek per second decoded whole GOPs and kept a core busy for minutes with software decoding on Linux.
- Explicit proxy generation through the existing codec provider strategy.
- FAST and precise export through the existing exact-frame provider contract.
- Temporal source-frame consumers using `SourceFrameService`.

The MP4 timestamp index preserves variable frame intervals and maps presentation order separately from decode order. Decoder sessions retain their GOP state across nearby forward requests. Output frames, workers, packet readers and failure caches stay in runtime owners, not project data. Canvas consumers apply container rotation; GPU playback and export receive the source rotation separately.

## Implementation and diagnostics

- `src/services/mediaRuntime/hevc/`: packet index, native/WASM adapters and adaptive provider.
- `src/services/mediaRuntime/codec/GopDecodeEngine.ts`: shared GOP engine, also used by MXF.
- `src/services/mediaRuntime/codec/LibavWorker.ts`: shared worker ownership and error propagation.
- `src/services/mediaRuntime/codec/libavThreads.ts`: thread budget per session purpose and the check for the threaded build.
- `src/workers/libavDecodeWorker.ts`: loads `libavcodec-mt` (pthreads) when threads were granted and the page is cross-origin isolated, otherwise `libavcodec`.
- `tools/libavcodec-wasm/`: reproducible FFmpeg n7.1.1 / emsdk 3.1.50 build; HEVC decoder and parser are enabled. `VARIANT=mt` builds the threaded binary.
- `public/wasm/libavcodec/SOURCE.md`: provenance, license, rebuild instructions and binary checksums.

Logger module `HEVC` records selection and failures. Provider diagnostics report `hwAccel: webcodecs` or `wasm-worker`, `wasmThreads` and `wasmThreadNote` (software decoding: frame threads in use and why not more), codec string, fallback reason, packet/seek statistics and decode latency. The source monitor displays load and failure state instead of leaving decoder failures unexplained.

Two engine faults that also affected the single-thread decoder and MXF long-GOP are fixed with this change. A consumer that asks for the next frame the moment one arrives (export) forced a decoder drain every 48 packets, sometimes before a reordered frame had been fed ("frame was not produced"). A request that arrived while the end of the clip drained (loop back from the last frame) failed the same way.

## Hardware decoding in Chrome on Linux

Chrome on Linux decodes H.265 only through VA-API, and only when the VA-API driver belongs to the graphics card Chrome renders on. Tested on 2026-11-22 with Chrome 156 on a laptop with an AMD Radeon 890M and an NVIDIA RTX 5080 (Chrome renders on the NVIDIA card through Vulkan):

| Setup | Result |
|---|---|
| Default | No VA-API device: Chrome skips the NVIDIA node and does not look further. H.265 is unsupported. |
| `--render-node-override=/dev/dri/renderD129 --enable-features=VaapiIgnoreDriverChecks` (decode on the AMD card) | H.265 Main and Main10 are reported up to 8192×4352, but the pictures arrive scrambled on the NVIDIA card and the GPU process crashes. Not usable. |
| `nvidia-vaapi-driver` 0.0.14 (Ubuntu 26.04) or 0.0.18 with `VaapiOnNvidiaGPUs`, Vulkan | H.265 is reported; the first decode fails and the GPU process restarts (0.0.18: `vaExportSurfaceHandle failed`). |
| `nvidia-vaapi-driver` 0.0.18 with `--use-angle=gl` on X11 | Decodes, but every picture is black. |

On a machine where Chrome renders on an Intel or AMD card with its Mesa VA-API driver, hardware H.265 can work; the editor then uses it automatically, because it asks the browser for the exact configuration and requires a real first picture.

## Validation (2026-11-23, frame threads)

- Chrome 156 on Linux (NVIDIA Vulkan, no native HEVC), editor served from the task worktree: a 2160×3840 30 fps x265 clip imported, placed on the timeline and played for 2 s in 2.02 s wall time; the provider reports `wasm-worker` with 8 threads, no playback jumps, and the preview shows the picture.
- Decode through the editor's worker: the table above; threads are returned when a session closes.
- A cold seek to an open-GOP leading picture returns the right frame (compared with FFmpeg's decode of the same frame and its neighbours).
- Targeted tests: thread budget, engine look-ahead with 7 and 11 held packets, tight request loop over 8 GOPs, seek during the end-of-clip drain, skipped pictures, open-GOP key frame choice, worker thread reporting, banner text.

## Validation (2026-10-13)

- Chrome/Linux without native HEVC: two original Pixel 4K portrait clips render in the source monitor; an additional Main10 fixture renders through WASM. H.264 still uses HTML playback.
- Timeline preview preserves portrait orientation. FAST and precise 3-second exports produce H.264 video plus non-silent audio; exported frames were inspected.
- Exact seeks at 0, 2, 9, 1 and 13.8 seconds match the original packet timestamps, including reverse/distant requests. Temporal reads and resumed proxy generation produce correctly oriented frames.
- Targeted regression suite: 101 tests covering capability/failure fallback, worker disposal/errors, VFR/reordering, orientation, source monitor, thumbnails, proxies, temporal frames and existing MXF/renderer behavior. Native success and failure paths are unit-tested; other operating systems have not been tested with this change.
