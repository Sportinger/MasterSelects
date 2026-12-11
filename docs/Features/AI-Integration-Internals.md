[Back to AI chat](./AI-Integration.md)

# AI chat internals

For developers and agents. User docs: [AI chat](./AI-Integration.md), [What the agent can do](./AI-Agent-Tools.md), [Transcription](./Transcription.md) and [Roto and segmentation](./Roto-And-Segmentation.md). Routes and lifecycles: [Kernel Client](./Kernel-Client.md). Segmentation, music-to-MIDI and transcription: [Roto, transcription and MIDI: inside](./AI-Segmentation-Internals.md).

## Scope

Model-powered editing through the private hosted-agent kernel and shared public editor tool catalog, plus multi-provider AI video/image/audio generation, local scene description, transcription, browser-local SAM 2 segmentation, native-helper MatAnyone2 matting, and local MuScriptor music-to-MIDI.

## FlashBoard Chat

> **One Direct workflow, three models:** the Model menu offers `Fast`
> (DeepSeek V4.1 Flash, `deepseek-flash`), `Medium` (GPT-5.6 Terra, medium
> reasoning, priority service tier) and `Slow` (GPT-5.6 Sol, high reasoning).
> All three run the identical Direct workflow (prompt, tools, resumable thread,
> browser tool execution, streaming) through the isolated Codex app-server and
> its authenticated same-origin relays; only the model differs. `Slow` is the
> default. The
> browser retains atomic tool validation, policy, confirmation, transactions,
> undo, and execution.
> See [Kernel Client](./Kernel-Client.md) for routes and lifecycles.

### Location
- Floating FlashBoard composer chat mode

### Features
- Interactive chat interface
- Development and production default to `Codex Direct`: one resumable Codex thread controls the live editor through the complete approved MasterSelects tool surface
- Direct calls every editor tool as the `chat` caller; its own media-generation tools (`inspectMediaGenerationModel`, `previewMediaGeneration`, `startMediaGeneration`, `getMediaGenerationStatus`) run as kernel operations. Tools the policy keeps from chat (app control such as `clickAppControl` or `probeSameOriginRequest`, local-project tools such as `openLocalProject`, `createLocalProject`, `saveLocalProjectAs`, `saveProject`, and dev-bridge diagnostics) are not on its tool surface, and a request for one returns a failed result naming the policy reason
- The same Direct conversation and active run remain visible when switching between `/chat` and the editor layout
- Compact Model menu with exactly `Fast`, `Medium` and `Slow`; all use the Direct workflow, on DeepSeek V4.1 Flash, GPT-5.6 Terra and GPT-5.6 Sol respectively. Slow is the default and Logic is neither shown nor requested by the UI
- The separate `Story` product workflow remains available from the prompt-path menu
- Conversation history
- Clear chat button
- Auto-scrolling
- Tool execution indicators

### Chat Providers

| Provider | Runtime | Configuration |
|---|---|---|
| `MasterSelects Hosted Agent` | Cloudflare edge plus private kernel; the server owns the actual provider/model route | Signed-in account with Hosted Agent V2 enabled |

Hosted chat keeps all provider and kernel credentials off the browser. The
browser has no provider-key setting, credential header, or direct provider
fallback. Production Direct and Fast both require the signed-in session;
unavailable access fails closed with a visible account, capability, credit, or
service error.

`Codex Direct` connects through the same-origin `/api/direct-codex/ws` WebSocket
route. In production Cloudflare validates the Origin and signed-in session,
binds the authenticated principal, and relays to the private kernel's bounded
`/kernel/direct-codex/ws` endpoint; that endpoint alone reaches the loopback
Codex app-server. In `dev:full`, the same public path resolves to the local
relay. Its opaque thread ID is retained in tab-scoped session storage, so
subsequent prompts resume the Codex context without resending the visible
transcript. Fast, Medium and Slow keep separate threads per conversation
because a thread stays bound to its model. DeepSeek has no hosted tool search,
so Fast receives a compact tool surface instead of deferred tools: everyday
editing and node tools with full schemas, the remaining chat tools by name and
one line, described on demand by the browser-local `getToolSchema`, and no
dev-bridge diagnostics or QA tools (about 14k instead of 58k input tokens per
model call). Fast uses low reasoning effort; Medium and Slow keep hosted tool
search and their own effort, except that `getTimelineState` and the node-authoring
tools (plus `captureFrame`) are loaded up front so node work does not begin with tool-search steps. After building a visual effect the agent checks one rendered frame against the request (a complete graph can still be wrong, e.g. a key with swapped branches) and exposes the values a user would tune as Effects tab sliders. All three stream reasoning and answer deltas in
real time. The active workspace
conversation ID binds the `/chat` and
floating editor projections, while a shared run owner prevents layout unmounts
from aborting the turn. Explicit Stop/New actions still interrupt or reset the
session.

Transcription modes are
`local`, `openai`, `deepgram`, and the `hybrid` Deepgram + OpenAI fusion path.

FlashBoard Chat includes a `Prompt Book` button for generation prompts, generated media, chat history, and tool-call history. The floating FlashBoard Chat is the primary AI editing surface.

### Hosted route choices

The editor does not expose raw provider names, product-model IDs, or the old
Very Fast/Fast/Slow class selector. Its Model menu contains three choices within
the Auto path, all on the resumable Direct app-server session: `Fast`
(DeepSeek), `Medium` (Terra) and `Slow` (Sol, the default).
The private kernel may retain Logic as an internal compatibility capability,
but the product UI neither renders nor requests it. The edge and private kernel
remain authoritative for availability, authentication, billing policy, and
the actual backend mapping.

### Editor Mode
For Hosted V2 editor work:
- Includes timeline context in prompts
- Builds the pinned, versioned atomic editor-tool catalog from
  `src/services/aiTools/editorToolCatalog.ts`
- Validates operation plans, revisions, results, and settlement bindings before
  they reach the shared dispatcher
- Applies the normal public policy, authorization, confirmation, transaction,
  and undo rules; the private kernel does not mutate the timeline directly

The Hosted V2 catalog and per-round batch are bounded by the versioned public
contract. The legacy Kie V1 request builder retains its separate 128-tool cap,
but that compatibility transport has no private production target.

In development, the same shared tool surface is also exposed in the browser console:

```javascript
window.aiTools.execute('splitClip', { clipId, time: 12.5 })
window.aiTools.list()
window.aiTools.status()
```

That console surface is dev-only. The Vite dev bridge routes into the same dispatcher, so chat, browser-console use, and external local agents all execute against the same shared tool registry.

## Media Generator Tray

### Location
- Bottom-right **Generate** tray inside the Media Panel
- Board view toolbar -> Generate

Generation launches from Media so generated results land directly beside imported assets.

### FlashBoard Prompt Mode
- Compact prompt composer for video, image, and audio generation
- The expanded AI tray is loaded lazily on hover/click interaction; the collapsed tray does not import the heavy FlashBoard runtime on idle startup.
- Active IN / OUT / REF assignments appear as removable media cards around the prompt box; image-to-video cards expose inline `IN`, `REF`, and `OUT` role controls
- Compact setting buttons such as model, aspect ratio, duration, image size, and mode open as inline submenus: the standard control row slides out, submenu pills stagger in, and the default row returns after selection
- Reference cards use pointer-proximity magnification in the compact Media tray, with previews scaling visually outside the tray without changing the prompt box height; crowded trays switch the reference cards into a vertical scroll strip
- Media Panel image, video, and audio files can be referenced by right-clicking them or dragging them onto the expanded prompt composer
- Hosted Kie.ai-backed image generation includes Nano Banana 2, Nano Banana Pro, GPT Image 2, Flux 2 Pro, Seedream 5 Lite, and Flux Kontext Pro/Max through the shared async image-provider adapter. GPT Image 2 Edit, Flux 2 Pro Edit, Seedream 5 Lite Edit, Recraft Remove Background, Recraft Crisp Upscale, and Topaz Image Upscale require at least one reference image before generation is enabled.
- Kie.ai utility image/video models are exposed in the same Image and Video category chips. Recraft and Topaz image utilities can run without a prompt but require image input; Topaz Video Upscale can run without a prompt but requires a video reference and uses the mode button for `2x` / `4x`.
- Kie.ai video generation includes hosted Kling 3.0, Seedance 2.5 / 2.5 Flash, Seedance 2.0 / Fast / Mini and Veo 3.1 Lite through MasterSelects Cloud, all as Market jobs polled through `recordInfo`. Runway left Kie.ai (2026-12) and is refused with `model_retired`; see [FlashBoard internals](./FlashBoard-Internals.md#contracts-and-invariants).
- The compact composer shows empty dashed capability slots for the selected video model's available inputs (`IN`, `OUT`, `REF`, `VID`, `AUD`) next to real reference cards. Resolution-capable models label their mode control with actual outputs such as `720p`, `1080p`, and `4K`.
- Nano Banana 2 and 2.1 accept up to 10 ordered reference images, Nano Banana Pro 8 and Nano Banana 3 14 (Kie limits checked 2026-12-11); extra references are not sent. Seedance 2.5 accepts multimodal image/video/audio references (up to 30 images, 10 videos and 10 audio files, 50 in total) and sends audio references as `reference_audio_urls` for lip-sync / performance timing; the composer labels generic references as `REF 1`, `REF 2`, ... so prompts can refer to them explicitly
- Seedance 2.5 cannot combine exact IN / OUT frames with multimodal references; the composer asks to remove one set. Adding an audio reference automatically enables the `Sound` toggle so the Kie.ai request also sends `generate_audio: true`. Seedance 2.0 and Fast accept exact IN / OUT frames only; their multimodal references are temporarily disabled.
- Suno Music and Suno Sounds are separate Music-category targets. Suno Music keeps the lyrics/style/negative-tags controls; Suno Sounds uses the normal prompt box plus the mode button for one-shot/loop sounds. Both run through hosted Cloud credits from the Media generator tray.
- The wand button in the composer refines the current prompt with GPT 5.6 Luna through the hosted Kie.ai route. It requires hosted access and has no direct-key fallback. The Original and Magic prompt boxes expand on focus for full reading/editing, and the Original text remains selectable for copying. The Magic prompt opens at full height briefly after refinement, then collapses to a compact scrollable height so the Generate controls stay anchored. Suno Music, Suno Sounds, Nano Banana, GPT Image, Flux, Flux Kontext, Recraft/Topaz utilities, Seedream, Imagen, Kling, Seedance and Veo targets use model-specific guidance so the refined prompt follows the selected model's input style and constraints.
- The collapsed Media tray shows separate `Chat` and `Generate` launch buttons. `Chat` opens a compact hosted-chat prompt window with model selection and the Prompt Book. The selected hosted model survives minimize/reopen, app restart, and HMR remount. The Kie.ai chat models (GPT 5.6 and 6.x, Claude Opus/Sonnet/Haiku 5.5, Claude Fable 5, Grok 4.7) come from `src/services/kieAi/chatModels.ts`; a stored retired model (for example `gpt-5-5`, `claude-opus-4-8`) switches to its successor.
- Compact chat requests include the fixed Media-chat prompt, current timeline summary, and callable editor tools. After a hosted-agent tool batch changes the timeline, the editor automatically captures one current preview frame and returns it as a validated multimodal tool result; explicit `getFramesAtTimes` remains available for comparing 3-8 moments. For visual questions and content-aware edits such as funny, highlight, storytelling, or scene-based cuts, captured frame grids are returned to the hosted provider as real multimodal image inputs instead of being reduced to text metadata. Transcript remixes convert source-word timestamps through the clip's placement, trim, speed, and reverse state, then continue from `splitClipAtTimes` through a fresh timeline read to `reorderClips` in the same turn because the split creates the IDs needed for the final arrangement. Tool calls route through the shared dispatcher and approval policy.
- Queued and running generations appear as Media Panel preview cards with output type, status, elapsed timer, prompt, metadata, and progress when the provider reports it. The tray can keep 100 local jobs active; hosted Kie.ai task starts are globally paced through a Cloudflare Durable Object at 19 starts per 10 seconds, so image, video, and Suno bursts share one provider-safe lane instead of producing 429s.
- The tray reuses the FlashBoard queue/import runtime without showing the full node canvas

### Backends

| Backend | Where it is used | Notes |
|---------|------------------|-------|
| `Private kernel` | Compact editor chat and deterministic intent compilation | Owns provider/model routing and orchestration. It returns bounded operation plans; it does not mutate browser state directly. |
| `Kie.ai` | Server-side provider for hosted FlashBoard media and other explicitly managed Cloud generation paths | Browser requests enter authenticated MasterSelects Cloud routes; provider keys never enter client settings or storage. It is not the public owner of editor-agent orchestration. |
| `MasterSelects Cloud` | FlashBoard production and hosted development | Owns hosted account/credit flow, signed-in `/api/kernel/*` relays, D1 turn lifecycle, service assertions, and server secrets. Media remains on `/api/ai/*`; editor chat uses the single `/api/kernel/normal/*` route family. |
| `ElevenLabs` | Hosted FlashBoard speech generation | The provider credential stays in the hosted service; browser requests use MasterSelects Cloud credits |
| `Suno` | FlashBoard music and sound generation | Suno Music and Suno Sounds use the hosted Cloud path from the Media generator tray |
| `OpenAI` | Hosted moderation and transcription; may also be selected privately by the kernel | Public browser code does not own the hosted-agent provider selection or credentials. |

Hosted AI behavior:
- Hosted AI is server-secret-only. Browser-supplied provider credentials are rejected.
- The Media generator tray routes supported media through MasterSelects Cloud.
- Cloud media pricing is shown in the Account dialog's scrollable price view only as MasterSelects Cloud credits. Its Change Plan action opens the full plan selector. Hosted Kie.ai media uses a `6x` vendor-credit conversion for margin after VAT, Stripe, and FX.
- Hosted compact chat charges by model round and allows each hosted model round to run for up to 180 seconds. If a tool call requires another hosted model follow-up, that follow-up request is charged separately; local tool execution itself is not a separate hosted charge unless the tool calls another hosted media route.
- Image generation providers implement the shared FlashBoard image-provider adapter, so adding another async image service is a catalog entry plus a provider adapter instead of another hardcoded job-service branch.
- ElevenLabs-only access opens the composer on the audio text-to-speech target.
- Service/provider labels in the tray reflect the active backend.
- Hosted ElevenLabs and Suno credentials stay server-side. Both charge logged-in users by hosted credits.

### Timeline Integration
- FlashBoard generated media imports under `AI Gen / Video`, `AI Gen / Images`, or `AI Gen / Audio`
- Video/image clips are placed on video tracks; generated ElevenLabs speech and Suno music behave like normal imported audio and route to an audio track

## AI Editor Tools

### Tool Registry (parity-gated)

The exported registry holds 260 tool definitions. Hosted chat uses
the policy-eligible definitions, prioritized and capped at 128; the dev bridge
can additionally reach explicitly registered diagnostics-only tools.
`tests/unit/aiToolRegistryParity.test.ts` checks coverage; non-chat asymmetries are explicit.

The exported tool groups are:
- Timeline state and selection
- Clip editing
- Track tools
- Visual capture and preview
- Analysis and transcript
- Media panel and local files
- Batch operations
- YouTube and downloads
- Transform
- Effects
- Keyframes
- Clip properties for every clip type: `describeClip`, `setClipProperties`, `setKeyframes` and `createClip` (see [Agent access](./Agent-Access.md#build-and-change-clips)). They are not in the kernel's pinned catalog yet, so the kernel does not call them; the dev bridge and agent access do.
- Playback
- Transitions
- Masks
- Stats and debug
- Node Workspace
- Motion Design shapes, ordered appearances, gradients, and Grid Replicator
- Flock clips (GPU swarm simulation graphs)
- Multicam: audio sync and multicam cut mode
- Stick figure rigs: `createRig` (Blank clip with a Stick Figure), `addActionClip`, `setActionTarget`, `listRigs` and the read-only `validateChoreography`

The chat and bridge code call the shared dispatcher, so the same registry is used in-chat and through the Vite dev bridge. Approval behavior is enforced in the chat UI before execution, while the dispatcher policy is the actual execution gate.

### Composition Graph And Beat Rules

`getCompositionGraph` reads the active composition's level-0 tracks, clips, media,
transitions and rule definitions without creating project state or transition bodies.
It accepts `trackIds`, an overlapping `timeRange` in timeline seconds, and a clip
`limit` (default 200, maximum 1000). Results report omitted records and members;
the complete response has a shared 350,000-character budget. Beat snapshots and
clip processing graphs are not included. Media piece counts cover the active
composition; filtered rule views retain ordered members, subject to the bounds.

`createBeatRule`, `updateBeatRule`, `releaseBeatRuleMember` and
`materializeBeatRule` delegate to the same undoable beat-rule actions as the UI.
Sources use the tempo map or an existing clip beat grid selected by clip ID and
`source`/`processed` provenance. `updateBeatRule` accepts exactly one parameter
patch, complete member order, source replacement, refresh request, or correction
reset. Release accepts one stable member ID per atomic action; materialize removes
the rule while preserving current clip values. Mutations return structured
conflicts, warnings, changed clip IDs and timeline revision/entity metadata.

`startClipBeatAnalysis({ clipId, force? })` requests background beat/onset analysis
without waiting for completion. Audio clips are analyzed directly; video clips
require linked audio, which becomes the returned `analyzedClipId`. The result
includes existing source/processed beat-grid IDs in `alreadyAvailable`.
`started` acknowledges dispatch; the shared analysis action handles artifact reuse
and active jobs. Poll `getCompositionGraph` on the analyzed clip for `beatGrid`
source/processed availability flags and an optional `analyzing` percentage.

All six tools are available to chat, the dev bridge, kernel, console and internal
callers. They are in the atomic editor catalog; tool selection and orchestration
remain private-kernel responsibilities. Rules are queried on demand rather than
copied into every project-context snapshot.

### Motion Design Tools

- `getMotionCapabilities` reports only renderer-backed primitives, appearances,
  blend modes, limits, and optional clip-specific property descriptors.
- `getMotionDesign` returns the full editable Motion definition, ordered
  appearances, stable appearance/gradient-stop ids, and effective Grid state.
- `createMotionShapeClip` creates rectangle, ellipse, polygon, or star clips with
  their primitive-specific dimensions.
- `updateMotionAppearances` retains its compact primary fill/stroke patch and also
  accepts atomic add, update, remove, move, duplicate, and visibility operations
  for ordered fills, strokes, and linear/radial gradients.
- `updateMotionProperties` animates registry-backed shape, appearance, gradient,
  and Grid values; `configureMotionReplicator` owns the bounded Grid shortcut.

### Media Listing And Multicam Tools

- `duplicateComposition` deep-copies a composition (for example to keep the
  current state as a version) into the same folder, optionally under a new
  `name` and opened afterwards (`open`). The active composition is copied from
  its live timeline; the result reports the copy's id, name, and clip/track
  counts next to the source counts, and transition or caption compositions fail
  with a reason. It is reachable through the dev bridge and the Direct tool
  surface; it is not yet part of the kernel's digest-pinned Fast V2 catalog
  (`KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES`), which needs a lockstep kernel pin
  update, and it does not take one of the 128 provider slots of the FlashBoard
  chat path. Details: [Media Panel](./Media-Internals.md#duplicating-compositions).
- `getMediaItems` lists the whole media panel, subfolders included, with each
  file's `folderPath` and per-type `fileCounts`; `folderId` narrows it to one
  subtree, `recursive: false` restores the one-folder listing, and
  `offset`/`limit` page large libraries (`hasMore`, `nextOffset`). A
  project whose media sits in folders therefore never reads as an empty pool.
- `addClipSegment` never stacks clips: an explicit target track must be free for
  the range, and `trackId: null` takes the first free compatible track or creates
  a new one.
- `syncClipsViaAudio` runs the timeline's Sync via Audio on the given clips as
  a background job (one undo step). The longest clip is the default master;
  matches below `minConfidence` (default `medium`) are reported in
  `failures` and left in place, so material that does not overlap the master
  recording is not moved to a random position. It returns the result or, while
  running, a `jobId` with phase, current clip, percent and ETA.
- `getAudioSyncStatus` waits (up to `waitMs`) for that job and returns the
  same progress or the aligned clips with their new start times. Jobs live for
  the page session.
- `setMulticamMode` builds or toggles multicam cut mode on the active
  composition and lists the camera angles with their key numbers.
- The in-app chat's multicam playbook places one camera per video track and
  one recording per audio track, syncs, then enables multicam.

### Flock Clip Tools

Atomic operations over a Flock clip's single authoritative `FlockDefinition`
(the same graph the Properties panel and the Node Workspace Flock view edit).
All mutating tools run inside the standard AI history batch (one undo step).

- `listFlockOperators` returns typed operator ports and parameter descriptors
  plus the built-in presets; `getFlockClip` returns a bounded summary (nodes,
  edges, exposed controls with their keyframe paths, compile diagnostics and
  runtime status such as state, alive count, step, memory and cache) and never
  particle arrays.
- `createFlockClip` and `applyFlockPreset` create or replace a graph from the
  presets (`free-swarm`, `krill-cloud`, `vortex`, `follow-path`,
  `technical-network`, `shrimp-pullback`, `violet-filaments`).
- `addFlockNode` adds one operator and optionally wires it in the same
  all-or-nothing step; `updateFlockNode`, `removeFlockNodes`,
  `connectFlockPorts`, `disconnectFlockEdge`, `exposeFlockParam` and
  `unexposeFlockParam` cover the rest of graph authoring with the same typed
  port, cycle and parameter validation as the UI.
- Flock parameters animate with the generic `addKeyframe` tool using
  `flock.node.<nodeId>.<param>[.x|.y|.z|.r|.g|.b]`. Those keyframes are stored
  in simulation source time: `time` stays clip-local and is converted, an
  explicit `sourceTime` targets a source second directly, and `getKeyframes`
  reports both `time` (source) and `clipLocalTime`.
- `scheduleFlockPrecompute` / `cancelFlockPrecompute` drive range precompute
  (poll `getFlockClip` → `runtime.cache.precomputeProgress`).
- `sampleFlockParticles` is a dev-bridge/console-only diagnostic returning at most
  256 particles; it is not offered to chat or the kernel catalog.

### Local File And Batch Workflows

- `executeBatch` groups multiple actions under one undo point and shares a single visual stagger budget.
- A batch action can consume data returned by a successful earlier action with `{"$batchResult":{"action":0,"path":"clipId"}}`. References are backward-only, resolve recursively inside argument objects/arrays, reject missing or unsafe paths, and make create-then-edit constructions possible without model-invented ids.
- Several clip tools default `withLinked: true`, so linked audio/video companions move, split, or delete together unless the caller opts out.
- `addMaskPathKeyframe` stores full `mask.{maskId}.path` snapshots, preserving vertex IDs so individual mask vertices can animate between keyframed shapes.
- Local filesystem tools such as `importLocalFiles` and `listLocalDirectory` run through the dev bridge in development or the Native Helper in production, and they still respect the file-access policy/allowed-root checks.

### Audio Intelligence Tools

- `startClipAudioIntelligence` starts background VAD, transcript alignment,
  speech-marker, prosody, and room-tone analysis. Its optional `features` list
  runs a subset; otherwise all five stages run.
- `getSpeechMarkers` returns bounded, pageable breaths, fillers, repetitions,
  false starts, and long pauses with source/timeline mappings and confidence.
- `findSilentSections` uses persisted voice activity first, live RMS second,
  and transcript gaps last. Every successful response includes
  `detectionSource` so an agent does not confuse model evidence with a fallback.
- Speech-marker text exposed through `getTimelineAnalysis` follows the existing
  `includeText` redaction and explicit external-data consent. Marker kind,
  timing, confidence, and counts remain available without text.

See [Audio Intelligence internals](./Audio-Intelligence-Internals.md) for artifacts, UI lanes,
kernel evidence, and editing behavior.

## AI Visual Feedback System

When the AI executes tools, the UI gives feedback so the user can see what is happening.

### Components

| File | Purpose |
|------|---------|
| `aiFeedback.ts` | Panel/tab switching, preview flashes, timeline marker animations |
| `executionState.ts` | Tracks whether an AI operation is active and manages stagger budget |
| `aiActionFeedbackSlice.ts` | Reactive state used by the UI for AI action feedback |

### Stagger Budget System

- A total budget is allocated per AI operation
- Visual delays share that budget so bulk actions feel deliberate
- Once the budget is exhausted, the remaining steps execute instantly

### Feedback Actions

| Action | Visual Effect |
|--------|--------------|
| `activateDockPanel()` | Switches to and focuses a dock tab |
| `openPropertiesTab()` | Opens a specific Properties tab |
| `selectClipAndOpenTab()` | Selects a clip and opens the relevant tab |
| `flashPreviewCanvas()` | Brief overlay flash on the preview |
| `animateMarker()` | Triggers a timeline marker animation |
| `animateKeyframe()` | Triggers a keyframe animation |

All feedback functions are guarded by `isAIExecutionActive()` so they only trigger during active AI tool execution.

Guided replay also renders semantic surface gestures. Custom mask creation and `addMaskPathKeyframe` resolve normalized vertices against the Preview panel, draw the path overlay, and animate the guided cursor through each vertex with click pulses before executing the semantic tool. Timeline edit tool calls are adapted into `TimelineEditOperation` replay descriptors, so compound split tools like `splitClipEvenly` derive their cursor path from the live clip timing and visit each generated cut point before the semantic tool executes. Media placement tool calls use the same pattern: `addClipSegment` animates a Media item into the Timeline with the real drop preview, while `importLocalFiles({ addToTimeline: true })` and `downloadAndImportVideo` move the guided cursor from Media/Downloads to the target Timeline time.

## Development Agent Control

External agents can execute reviewed editor tools only in a local development session. The agent/model runtime is self-hosted and connects through the MCP adapter; MasterSelects does not bundle a second model harness.

### Development HMR bridge and MCP adapter

In development, the Vite dev server proxies tool calls through HMR:

```
POST /api/ai-tools -> Vite server -> HMR WebSocket -> browser -> executeAITool() -> HMR -> HTTP response
```

- Implemented in `src/services/aiTools/bridge.ts`
- Uses `executeAITool(..., 'devBridge')` so the caller context is explicit
- Sends presence heartbeats and tab-targeting metadata through HMR
- Supports `_list` and `_status` meta-commands alongside tool execution
- Shares the dev bridge auth token and only accepts loopback browser origins
- `GET /api/ai-tools` reports bridge/tab status without auth; `GET /api/ai-tools/auth-check` validates the bearer token without dispatching a browser tool
- A request names its tab with a top-level `targetTabId` (or `tabId`, the field name of the status listing; both must agree). Without one the bridge picks the focused tab, so name it whenever more than one tab is connected
- Dev-only browser helpers expose the same surface as `window.aiTools.execute()`, `window.aiTools.list()`, and `window.aiTools.status()`
- `npm run mcp` exposes the reviewed tool set to a local MCP client with explicit confirm/dry-run, idempotency, and timeout controls
- Production builds and the Native Helper do not expose an external-agent tool bridge

## Hosted AI Safety And Audit

Hosted `/api/ai/chat`, `/api/ai/video`, and hosted generation paths in `/api/ai/audio` run a server-side OpenAI `omni-moderation-latest` preflight before provider calls. Flagged requests and moderation failures are blocked before credits are spent or provider jobs are created.

The preflight checks the request text and, separately, every attached image: captured frames and chat images (data URLs or base64 sources), plus start/end images, image inputs, and image references of generation requests (data or http URLs). Each image is classified in its own request, up to the newest 12 unique images per call. An image blocks the request when it is flagged `sexual`, `sexual/minors`, or `violence/graphic` (reported as `image:<category>`); other image flags such as non-graphic violence do not block. A failed image check blocks like a failed text check. Verdicts for inline image data are remembered per worker isolate by SHA-256 for one hour (up to 500 entries), so frames resent with a chat history are not classified again; failed checks and http-URL images are never cached. Video and audio references are not classified, and base64 bytes never enter the moderation text. This is a classifier, not a hash match against known-illegal material.

Requests relayed to the private kernel through `/api/kernel/*` are checked at the Cloudflare edge before they are forwarded: the hosted-agent (Normal Path) turn start moderates the request text (non-graphic `violence` is allowed for editing requests) and inline `data-url` visual references, every `timeline.visual.capture-grid.v1` frame grid in an operation result is classified before the result reaches the kernel, and Seedance preproduction uploads are checked by classifying every contact sheet plus every fourth source frame. Blocked requests return `content_policy_violation` (HTTP 400), unavailable checks return `moderation_unavailable` (HTTP 503), and both are recorded in `ai_audit_events` without image bytes. Visual references sent as `authenticated-ref` are not classified at the edge. Direct Codex chats (`/api/direct-codex/ws`) are checked in the kernel relay: turn text as described in [Kernel Client](Kernel-Client.md), and every inline image in a client message (attached references and tool-result frames) with the same image categories. A blocked or unchecked reference rejects the turn; a blocked or unchecked tool-result frame is replaced by a text notice so the tool call still completes without the image.

Async hosted media jobs that fail during provider status processing refund their original hosted credit charge once, update the failed usage event to zero credits, refresh the account balance, and show the user a failure dialog with the refunded credit amount and job ID.

Hosted AI requests are also logged best-effort into D1:

- Chat completions are recorded in `chat_logs` with model, request/response payloads, tool calls, token counts, credit cost, duration, and error state
- Chat, image/video generation, Suno, and ElevenLabs speech requests are recorded in `ai_audit_events`
- Audit fields include user ID, request ID, idempotency key, feature, provider, model, prompt/request payload, moderation status/categories, task ID when available, credit cost, status/error, user agent, and a salted IP hash
- Hosted AI routes reject browser-supplied provider credentials; there is no BYO provider-key path

Authenticated users can inspect that history through:

- `GET /api/ai/chat-history`
- `GET /api/ai/chat-history?id=<log-id>`

## Scene Description

AI Scene Description is available for selected video clips in the Properties
analysis tab. A separate Scene Description panel loads only from older saved
layouts; no menu offers it. It uses the local
Qwen3-VL Python server at `http://localhost:5555`, not a hosted chat provider.
The service analyzes the selected source range, stores scene segments with the
project's media artifacts when a project is open, and supports cancellation and
clearing descriptions.

## Configuration

### Integration Credential
Settings dialog -> Integrations supports only the optional YouTube Data API v3 key.

Hosted cloud access for chat/video does not use a user-entered API key in the desktop settings panel. It comes from the signed-in hosted account and credit balance. Kie.ai is server-managed only.

### No API Key Required
- SAM 2 AI Segmentation runs entirely in the browser
- MatAnyone2 video matting and MuScriptor music-to-MIDI run locally through isolated Native Helper sidecars
- Local Whisper transcription runs in-browser

### Storage
The optional YouTube key is stored encrypted in IndexedDB via Web Crypto API. AI provider credentials are not stored in the browser or project. SAM 2 model files are stored in OPFS. MatAnyone2 and MuScriptor runtime state and model files live in isolated Native Helper provider directories. MuScriptor's gated HuggingFace token is deliberately transient.

### Security Considerations
- Encryption at rest protects against casual inspection, not same-origin scripts or browser extensions
- Project files contain no AI provider-key sidecar
- Log output is redacted before buffering and before being exposed via the AI tool bridge
- Development agent-control calls are loopback-only and tokened; the Native Helper does not forward editor tools

See [Security](./Security.md) for the full security model.

## Tests

Tool definition integrity is covered by the unit tests in `tests/unit/aiToolDefinitions.test.ts`.

## Sources

*Source: `src/main.tsx`, `src/components/panels/media/MediaAIGenerativeTray.tsx`, `src/components/panels/flashboard/FlashBoardComposer.tsx`, `src/components/panels/SAM2Panel.tsx`, `src/components/panels/SceneDescriptionPanel.tsx`, `src/components/preview/SAM2Overlay.tsx`, `src/services/sam2/SAM2Service.ts`, `src/services/sam2/SAM2ModelManager.ts`, `src/services/sam2/sam2Worker.ts`, `src/stores/sam2Store.ts`, `src/services/aiTools/`, `src/services/aiTools/aiFeedback.ts`, `src/services/aiTools/executionState.ts`, `src/services/aiTools/bridge.ts`, `src/services/sceneDescriber.ts`, `src/services/cloudAiService.ts`, `src/services/flashboard/`, `functions/api/ai/chat.ts`, `functions/api/ai/chat-history.ts`, `functions/lib/chatLog.ts`*
