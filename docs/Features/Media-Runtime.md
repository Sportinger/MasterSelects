# Media Runtime

[Back to Index](./README.md)

For developers and agents. User docs: [Preview](./Preview.md) and [Slot Grid](./Slot-Grid.md).

The media runtime is the shared source and session registry for video, audio and image playback across timeline clips, preview, scrubbing, export, RAM preview and slot or background layers. Instead of giving every clip its own decoder, it keeps one runtime per source, lets several decode sessions live on it and chooses a frame provider per source codec. It also owns the runtime handles that must never reach project data: object URLs, media elements, scrub audio and live inputs.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 250" role="img" aria-labelledby="mr-diagram-title">
<title id="mr-diagram-title">Clips, slot decks and layers bind to one runtime per source ID; the runtime holds sessions for interactive, background, export and RAM preview use; each session has a frame provider chosen per codec, and a small frame cache sits on the runtime</title>
<defs><marker id="mr-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="140" height="44" rx="4"/><text x="22" y="47">Timeline clips</text>
<rect class="docs-diagram-clip" x="10" y="80" width="140" height="44" rx="4"/><text x="22" y="107">Slot decks</text>
<rect class="docs-diagram-clip" x="10" y="140" width="140" height="44" rx="4"/><text x="22" y="167">Layers, preview</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="200" y="70" width="150" height="64" rx="4"/>
<text x="212" y="96">Runtime</text><text x="212" y="116">per source ID</text>
<rect class="docs-diagram-clip" x="400" y="20" width="150" height="44" rx="4"/><text x="412" y="47">Sessions</text>
<rect class="docs-diagram-clip" x="400" y="140" width="150" height="44" rx="4"/><text x="412" y="167">Frame cache (12)</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="590" y="20" width="120" height="44" rx="4"/><text x="602" y="47">Provider</text>
<rect class="docs-diagram-lane" x="400" y="200" width="310" height="40" rx="4"/>
<text x="412" y="225">Leases: URLs, elements, audio</text>
<path d="M150 42 L198 90" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
<path d="M150 102 L198 102" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
<path d="M150 162 L198 114" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
<path d="M350 90 L398 46" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
<path d="M350 114 L398 158" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
<path d="M550 42 L588 42" stroke="currentColor" fill="none" marker-end="url(#mr-arrow)"/>
</svg>
<figcaption>Owners retain a runtime; sessions on it carry the frame providers.</figcaption>
</figure>

- **Runtime.** The registry resolves a source ID for a descriptor and keeps one runtime per ID. Owners (clips, slot decks, layers) retain and release it, so clips that resolve to the same ID share one runtime.
- **Sessions.** A runtime hosts decode sessions keyed by a session key, each with a policy: `interactive`, `background`, `export` or `ram-preview`. A session tracks the current playback time, the last access, the current frame timestamp and, optionally, the frame provider it owns.
- **Providers.** A frame provider is the playback-facing API: current time, play, pause and seek, full or simple mode, debug information and the current decoded frame. Which provider a source gets depends on its codec ([Frame providers](#frame-providers)).
- **Bindings.** `clipBindings.ts` binds clips or other owners to a runtime and session (`bindSourceRuntimeToClip`, `bindSourceRuntimeForOwner`); `runtimePlayback.ts` chooses session keys, shares preview and scrub sessions and looks up providers. Release hooks drop sessions and ownership on clip or layer teardown.
- **Leases.** Object URLs, media elements and scrub audio are acquired and released through runtime-owned lease managers, outside the saved timeline state. `liveInputRuntime.ts` manages display capture, camera and composition-feedback streams, exposes their video elements to render consumers and releases the streams when an input is removed or disconnected.

## Key files

| File | Role |
|---|---|
| `src/services/mediaRuntime/registry.ts` | Source IDs, runtimes, sessions, frame cache |
| `src/services/mediaRuntime/contracts.ts`, `types.ts` | Kinds, policies, provider and lease contracts |
| `src/services/mediaRuntime/clipBindings.ts` | Binding clips and owners to runtimes |
| `src/services/mediaRuntime/runtimePlayback.ts`, `runtimePlaybackPlanning.ts` | Session keys, shared sessions, provider lookup |
| `src/services/mediaRuntime/providerSelection.ts` | Provider plan per codec |
| `src/services/mediaRuntime/runtimeProviderReservation.ts` | Admission of provider resources |
| `src/services/mediaRuntime/codec/` | Shared base of codec providers |
| `src/services/mediaRuntime/hevc/`, `hap/`, `dxv/`, `mxf/`, `prores/` | Codec providers |
| `src/services/mediaRuntime/webCodecsPlayback.ts` | Main-thread WebCodecs player |
| `src/services/mediaRuntime/workerWebCodecsFrameProvider.ts` | WebCodecs in the render worker |
| `src/services/mediaRuntime/sourceFrames/` | Shared background source-frame decoding |
| `src/services/mediaRuntime/*Leases.ts` | Object URL, element, scrub audio leases |
| `src/services/mediaRuntime/liveInputRuntime.ts` | Live inputs |
| `src/services/mediaRuntime/linkedMediaSourceRuntime.ts`, `remoteFile.ts` | Original and linked sources, remote bytes |
| `src/services/mediaRuntime/persistedStateGuard.ts` | Runtime handles kept out of saved state |
| `src/services/mediaRuntime/mediaDataLevels.ts` | Video or full range |
| `src/services/project/mediaObjectUrlManager.ts` | Primary object URL per media item |
| `src/services/slotDeckManager.ts`, `layerPlaybackManager.ts` | Slot decks and background layers |

## Contracts and invariants

### Runtime identity

A descriptor can carry an explicit source ID, a `mediaFileId`, a file hash, an absolute file path, a `File` (name, size, last-modified time) or a file name. The registry resolves the source ID in that order: `sourceId`, then `media:<mediaFileId>`, `hash:<fileHash>`, `path:<normalized path>`, `file:<kind>:<name>:<size>:<lastModified>`, and last `name:<kind>:<fileName>`. A descriptor with none of these has no runtime.

### Frame cache

Each runtime keeps a least-recently-used cache of at most 12 source frames by default (HEVC and MXF GOP providers set `frameCacheLimit = 0` and cache none) and clones cacheable frames where it can. Reads accept a timestamp tolerance that depends on playback state and frame rate (at least 0.12 s while playing, 0.06 s while paused). It is not a replacement for the scrub and RAM preview caches ([Exact frames: inside](./Preview-Frame-Internals.md)).

### Frame providers

`selectRuntimeFrameProviderPlan` chooses a provider plan from the video codec:

- **H.265** (`hvc1`, `hev1`, `hevc`): the HEVC provider, which tries WebCodecs when the file opens and falls back to WASM ([H.265 / HEVC Decoding](./HEVC-Decoding.md)).
- **MXF:** AVC essence (`mxf:avc-intra`, `mxf:avc-lgop`) decodes through WebCodecs; DNxHD and MPEG-2 essence through the libavcodec WASM worker pool. Other MXF essence is unsupported and never falls back to the browser decoder, which cannot open MXF ([MXF Browser Decode](./MXF-Browser-Decode.md)). MXF files are only recognized while `flags.mxfBrowserDecode` is on; it equals `import.meta.env.DEV`, so production builds do not reach this path.
- **HAP** and **DXV:** their own providers are the only path; there is no browser decoder for them ([DXV](./DXV.md)).
- **ProRes:** TurboRes while `flags.turboResProRes` is on (default `true`); otherwise the default path. ProRes RAW is unsupported ([ProRes Browser Decode](./ProRes-Browser-Decode.md)).
- **Everything else:** the default backend. With the default flags it creates no runtime provider, and the clip plays through its HTML video element. A main-thread WebCodecs provider needs full WebCodecs playback (`flags.useFullWebCodecsPlayback`, default `false`, persisted as `webCodecsEnabled` in `settingsStore`; no settings control sets it). The worker provider (`WorkerWebCodecsFrameProvider`) needs a worker render host mode, which `flags.workerFirstRenderHost` (default `false`) gates; a development build's `?renderHost=…` and the `setRenderHostMode` AI tool (callers `devBridge`, `console`, `internal`) switch it on. The caller must also ask for the worker provider (`preferWorkerWebCodecs`, set by the full-WebCodecs and reverse-playback coordinators).

Codec providers share `CodecFrameProviderBase`: a latest-wins request queue with epoch-based cancellation, one-packet prefetch for forward playback, half-open packet intervals and an exact-seek contract. A new backend supplies only its packet source and its packet-to-`VideoFrame` decode. Before a provider is created, `reserveRuntimeProviderResources` asks the timeline runtime coordinator to admit its resources for the session's policy; a refused reservation carries the decision and creates no provider.

### Shared preview and scrub sessions

When exactly one active clip occupies a track and the source has a full-mode WebCodecs player or a codec provider, `runtimePlayback.ts` derives a shared interactive session key (`interactive-track:…`) or scrub key (`interactive-scrub:…`). Preview consumers then reuse that provider instead of creating an equivalent one for the same source and track. With the default flags only codec-provider sources (HEVC, TurboRes, HAP, DXV) share sessions. An MXF long-GOP source has one transport cursor, so paused scrubs reuse its warm decoder.

### Source frames for temporal effects

`SourceFrameService` serves temporal consumers such as Slit Scan and the runtime's exact frame cache with one background decoder per source, separate from the interactive sessions. Callbacks consume borrowed frames immediately, so jobs never hold many decoder surfaces. The rules for multi-time sampling are in the architecture note *Temporal frame access* (`docs/architecture/Temporal-Frame-Access.md`).

### Slot and background playback

The Slot Grid's warm decks use these bindings while the `useWarmSlotDecks` flag is on (the default). `slotDeckManager` prepares every filled slot; its media loaders (`src/services/layerPlayback/slotRigMedia.ts`, `clipMediaLoaders.ts`) bind the video, audio and image sources through `bindSourceRuntimeForOwner`; `layerPlaybackManager` adopts a prepared deck onto a live layer. Deactivation releases the deck pin, or the runtime session and the owner's retain. Slot playback, background layers and the main preview share runtime sources and sessions but keep separate playback coordination.

### Object URLs and leases

- Every media item has one primary object URL (`mediaObjectUrlManager.ts`). A newer open of the same media (after **Take over editing**, a reload, or a linked medium opened on demand) retires the previous URL instead of revoking it under its consumers: lazy timeline media elements are released and rebuilt from the current source, scrub preload sessions and their cached frames for that URL are dropped, consumers that still hold the old URL resolve it to the current one, and the browser releases the old URL after 5 seconds.
- Concurrent opens of one linked medium (playhead demand and the composition source check, for example) share one open, so only one primary URL is created.
- A media item can play its original file or a linked source (`MediaSourceSelection`: auto, original or a linked source ID); `linkedMediaSourceRuntime` remembers both files and which one is active.
- A `RemoteFile` stands for bytes on another device in a shared project: it reads and plays like a local file but cannot be handed to a worker, so work that reads whole files leaves it alone.

### Runtime handles stay out of saved state

`persistedStateGuard.ts` checks state meant for saving for runtime handles (`file`, `fileHandle`, `objectUrl`, `videoElement`, `audioElement` and similar keys) and reports each violation with its path, together with whether the state survives `structuredClone` and a JSON round trip. Files, handles, object URLs, elements, frames and decoders belong to the runtime, never to project data.

### Data levels

`mediaDataLevels.ts` decides how a video's 8- or 10-bit code values map to black and white. Camera files flagged as video range (16–235) often record superwhites up to 255; decoded as video range they clip to white. Decoding such a file as full range (0–255) keeps the superwhites, with blacks and whites slightly inside the picture for a grade to set. The override applies only to MXF camera essence (`supportsDataLevelsOverride`: AVC-Intra, AVC long-GOP, DNxHD, MPEG-2); other files keep their flagged range. Because MXF needs `flags.mxfBrowserDecode`, production builds do not reach it. A level change calls `resetMediaDecoders` so the decoders are rebuilt.

## Tests

| Test | Covers |
|---|---|
| `mediaRuntime.test.ts`, `mediaRuntimeContracts.test.ts` | Registry, identity, sessions |
| `mediaRuntimeFrameCacheLimit.test.ts` | The 12-frame cache |
| `mediaRuntimeProviderSelection.test.ts` | Provider plans per codec |
| `workerWebCodecsFrameProvider.test.ts`, `runtimeProviderRenderWake.test.ts` | Worker provider, presentation wake |
| `mediaRuntimeObjectUrlLease.test.ts`, `mediaRuntimeMediaElementLease.test.ts`, `mediaRuntimeScrubAudioLease.test.ts` | Leases |
| `mediaObjectUrlManager.test.ts` | Primary URLs, retiring old ones |
| `sourceFrameService.test.ts`, `sourceFrameReader.test.ts` | Source frames |
| `slotDeckRigs.test.ts`, `layerPlaybackCrossfade.test.ts` | Slot decks, layers |
| `persistedStateRuntimeHandles.test.ts`, `mediaDataLevels.test.ts` | Saved-state guard, data levels |

All files are in `tests/unit/`. Run them by name: `npx vitest run tests/unit/mediaRuntime.test.ts`.

## Debugging

- Preview stalls, drift and decode/render mismatches: [Playback Debugging](./Playback-Debugging.md); the render side is in [GPU Engine](./GPU-Engine.md). The AI tools `getStats` and `getPlaybackTrace` record playback health and timing.
- A clip that does not share a session with its neighbour on the track: shared sessions need exactly one active clip on the track and a full-mode WebCodecs player or a codec provider.
- A source with an unsupported provider plan: `describeUnsupportedProviderPlan` names the reason (ProRes RAW, unsupported MXF essence, MXF decoder unavailable).
- `ERR_FILE_NOT_FOUND` on media element loads after a reopen means an object URL was revoked while consumers still used it; replaced primary URLs must go through the manager's retire path.
- `resetMediaDecoders(mediaFileId)` drops the decoders of every runtime of one media item; the data-levels watcher uses it so a level change takes effect.
