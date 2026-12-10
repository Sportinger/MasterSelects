# ProRes browser decode

For developers and agents. User docs: [Bring files in](./Media-Import.md).

MOV and MP4 files with ProRes video play, scrub and export in the browser, also where the browser itself cannot decode ProRes. The [TurboRes](https://www.npmjs.com/package/turbores) WASM decoder (npm `turbores` 1.2.2) runs as a `RuntimeFrameProvider` backend beside WebCodecs. The same backend decodes ProRes inside MXF, which is on in dev builds only ([MXF browser decode](./MXF-Browser-Decode.md)).

**Switch:** `turboResProRes` in `src/engine/featureFlags.ts`, default `true`, so it is on at www.masterselects.com. It is read by provider selection for playback, the Source Monitor and Media hover preview (`runtimePlayback.ts`), nested compositions (`compositionRender/sourceLoaders.ts`), thumbnails, proxies and both export modes. `window.__ENGINE_FLAGS__.turboResProRes` toggles it at runtime. Off, ProRes falls back to the existing WebCodecs, HTML media, proxy and Native Helper behaviour.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 120" role="img" aria-labelledby="prores-path-title">
<title id="prores-path-title">A MOV or MP4 file is read in ranges through Mediabunny; each ProRes packet goes to the TurboRes WASM decoder, which outputs planar frames wrapped as VideoFrames for the media runtime session; the session feeds preview, Source Monitor, thumbnails, proxies and export.</title>
<rect class="docs-diagram-clip" x="10" y="35" width="130" height="50" rx="6" />
<text x="75" y="58" text-anchor="middle">MOV / MP4</text>
<text x="75" y="75" text-anchor="middle">range reads</text>
<rect class="docs-diagram-clip" x="170" y="35" width="130" height="50" rx="6" />
<text x="235" y="58" text-anchor="middle">ProRes packet</text>
<text x="235" y="75" text-anchor="middle">(Mediabunny)</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="330" y="35" width="130" height="50" rx="6" />
<text x="395" y="58" text-anchor="middle">TurboRes</text>
<text x="395" y="75" text-anchor="middle">WASM decoder</text>
<rect class="docs-diagram-clip" x="490" y="35" width="110" height="50" rx="6" />
<text x="545" y="65" text-anchor="middle">VideoFrame</text>
<rect class="docs-diagram-clip" x="630" y="35" width="120" height="50" rx="6" />
<text x="690" y="58" text-anchor="middle">runtime session</text>
<text x="690" y="75" text-anchor="middle">→ consumers</text>
<path d="M140 60 L166 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M300 60 L326 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M460 60 L486 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M600 60 L626 60" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>Consumers: WebGPU preview, Source Monitor, thumbnails, proxies and export.</figcaption>
</figure>

TurboRes is not part of `WebCodecsPlayer` and owns no audio. Decoder, frame pool, packets, workers, `File` and `VideoFrame` references are session-owned runtime state, never in Zustand or project JSON.

### Formats

Provider selection (`src/services/mediaRuntime/providerSelection.ts`, `prores/turboResCodecIdentity.ts`) sends every classic ProRes FourCC to TurboRes:

| FourCC | Format | Validation |
|---|---|---|
| `apco`, `apcs` | 422 Proxy, 422 LT | decoded |
| `apcn` | 422 | proven in Chromium (below) |
| `apch` | 422 HQ | fixture-proven |
| `ap4h`, `ap4x` | 4444, 4444 XQ | routed, also in production; alpha output not validated visibly |
| `aprn`, `aprh` | ProRes RAW | `unsupported` plan, reported |

Interlaced ProRes is rejected with "Interlaced ProRes is not enabled" (inside MXF: "Interlaced ProRes in MXF is not enabled"). The provider only accepts output formats the browser can turn into alpha-safe `VideoFrame`s (`turboResVideoFrameCapabilities.ts`); with none it fails with "Browser accepts no alpha-safe TurboRes output". The WebGPU path is mostly RGBA8: kept 10/12-bit and HDR metadata does not mean end-to-end HDR or high-bit-depth monitoring and export.

### Import and project data

MOV and MP4 metadata is read independently of `<video>` support. The media record keeps the raw `videoCodecId` FourCC plus friendly codec, duration, fps, coded and display size, rotation, pixel aspect, colour hints, HDR and alpha capability and audio metadata; older projects keep these optional and probe missing ISOBMFF metadata lazily. Project restore rebinds runtime ids to the restored video and audio clips.

Alpha is judged by codec, not by the container probe, which reads only VP8/VP9 alpha and calls ProRes 4444/XQ and HAP Alpha opaque. `resolveVideoCanBeTransparent()` (`src/services/mediaMetadata/videoAlphaCapability.ts`) reports opaque only for codecs without an alpha plane (H.264, ProRes 422, HAP/HAP Q, MPEG-4, AV1). Occlusion culling uses the same check, so a full-frame ProRes 4444 overlay never hides the tracks beneath it.

### Consumers

- Preview, paused display, scrubbing, forward and reverse playback and loops request frames through the same provider session.
- The Source Monitor draws a provider-backed canvas instead of an unplayable `<video>` element.
- Media and timeline thumbnails request a single TurboRes frame (`turboResOneFrame.ts`).
- Proxy and scene-cut generation use a decoded-frame strategy with their usual JPEG and backpressure pipeline ([Proxies: inside](./Proxy-Internals.md)).
- Audio is independent: linked audio, waveforms, audio proxies and export mixing never depend on ProRes video playback.
- Export requests exact provider frames and feeds ordinary `VideoFrame`s to the WebGPU renderer. Packet intervals are half-open with floating-point tolerance only at the edges, so 24 fps output from a 23.976 fps source gets the correct preceding source frame.

### Paused stepping and scrub release

A paused ProRes clip has two provider sessions per track: the playback session (`interactive-track:`), which paused frame steps and seeks move, and the scrub session (`interactive-scrub:`), which follows a playhead drag. After a drag, a scrub settle keeps the preview on the scrub session's release frame until the playback session catches up. The paused provider path ends the settle as soon as the playback provider shows the target frame, the playhead moves to another source frame or the deadline passes (`videoSyncPausedSettle.ts`).

The layer cache rebuilds without a playhead change when a session frame provider attaches, is replaced or goes away (`getSessionFrameProviderRevision` in the media runtime registry), and when a clip gains or loses its scrub settle, so the asynchronously loading provider shows its first frame after a reload or import. HTML sync does not seek the clip's `<video>` element while the provider loads, and Playback Health does not monitor it, so paused ProRes clips raise no `READYSTATE_DROP` or `FRAME_STALL` anomalies.

### Scheduling and memory

The runtime coordinator admits two resources per provider session: a runtime binding and a frame provider. Estimates cover bounded demux, decoder and frame memory, not the whole file (`turboResResourceEstimate.ts`). Shared memory is used only when TurboRes and the browser report it available; otherwise message-passing workers decode. Concurrency is bounded by policy and never defaults to all logical cores per clip.

## Key files

| File | Role |
|---|---|
| `src/services/mediaRuntime/prores/` | provider, packet source, codec identity, output capabilities, one-frame reads |
| `src/services/mediaRuntime/providerSelection.ts` | backend choice per codec |
| `src/services/mediaRuntime/runtimePlayback.ts` | sessions for playback |
| `src/services/mediaMetadata/videoAlphaCapability.ts` | alpha by codec |
| `src/services/layerBuilder/videoSyncPausedSettle.ts` | scrub release |

## Contracts and invariants

- A decode session owns its provider and its coordinator lease; replacing or disposing it destroys the provider and releases the lease exactly once.
- Clip deletion, project replacement and removal of a no-audio linked placeholder release their media-runtime owner. A repeated import, scrub and delete probe returns TurboRes provider, session and resource counts to zero.
- ProRes RAW and interlaced ProRes are reported, never shown as black frames.
- Timing policy and decode backend stay separate. Temporal readers follow the shared contract in [Temporal frame access](../architecture/Temporal-Frame-Access.md).

## Tests

Unit: `tests/unit/turboResCodecIdentity.test.ts`, `turboResFrameProvider.test.ts`, `turboResConformanceProbe.test.ts`, `turboResVideoFrameCapabilities.test.ts`, `turboResThumbnail.test.ts`, `turboResProxyStrategy.test.ts`, `audioProxyProRes.test.ts`, `videoAlphaCapability.test.ts`, `videoSyncPausedSettle.test.ts`, `timelineRuntimeCoordinatorContracts.test.ts`.

Browser evidence on Windows Chromium, shared memory, concurrency 4:

- A real 1920×1080 23.98 fps `apcn` MOV shows in the WebGPU preview; scrubbing, forward and reverse playback and loop wrap run without a freeze.
- A 60-second browser export gives 1800 frames with independent audio: 14.3 MB, H.264 1920×1080 30 fps plus stereo AAC 48 kHz.
- A full reload and project restore rebuild the runtime source.
- Removing a no-audio `apch` fixture drains two active TurboRes sessions to zero providers, leases and sessions.

**Open validation:** ProRes 4444/XQ straight and premultiplied alpha through visible WebGPU output; Chromium message-passing mode, Firefox and Safari; macOS and Linux/Mesa presentation; 4K single source, overlaps, scrub storms, export and memory recovery at 4K. The RGBA8/HDR limits and interlaced media have no product message.

## Debugging

- `getStats.providerRuntime.providers` marks TurboRes providers with `providerKind: "turbores"`.
- `getStats.codecProviders[].debug` holds `codec` (`turbores:<fourCC>`), `emittedPixelFormat`, `hwAccel` (`wasm-shared-memory` or `wasm-worker`), `decodeQueueSize`, `prefetchedFrameCount`, `discardedFrameCount`, `decodeErrorCount` and `lastDecodeLatencyMs`.
- `getStats.timelineRuntimeCoordinator` shows active runtime-playback leases, session and frame-provider counts and estimated heap use.
- `Logger.enable('RuntimePlayback')` reports provider initialisation failures with the media source and FourCC.
