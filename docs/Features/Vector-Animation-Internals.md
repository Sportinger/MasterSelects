# Vector animation internals

For developers and agents. User docs: [Vector Animation](./Vector-Animation.md).

## Architecture

Lottie and Rive files are first-class media items (`type: 'lottie'` or `type: 'rive'`) and timeline clips of the same source type on video tracks. Each clip gets a dedicated runtime canvas; the canvas is a dynamic texture source, so the compositor, nested compositions, slot and background playback, thumbnails and export use it like any other canvas-backed layer. There is no separate export renderer.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Vector animation flow: timeline time is mapped to an animation time, the Lottie or Rive runtime draws that frame on the clip canvas, the texture manager uploads it every frame, and the compositor uses it in preview and export">
<rect class="docs-diagram-clip" x="10" y="40" width="140" height="60" rx="6"/>
<text x="80" y="66" text-anchor="middle">timeline time</text>
<text x="80" y="86" text-anchor="middle">+ clip settings</text>
<rect class="docs-diagram-clip--alt" x="180" y="40" width="180" height="60" rx="6"/>
<text x="270" y="66" text-anchor="middle">VectorAnimation-</text>
<text x="270" y="86" text-anchor="middle">RuntimeManager</text>
<rect class="docs-diagram-clip" x="390" y="40" width="150" height="60" rx="6"/>
<text x="465" y="66" text-anchor="middle">Lottie / Rive</text>
<text x="465" y="86" text-anchor="middle">runtime canvas</text>
<rect class="docs-diagram-clip" x="570" y="40" width="180" height="60" rx="6"/>
<text x="660" y="66" text-anchor="middle">TextureManager</text>
<text x="660" y="86" text-anchor="middle">→ preview · export</text>
<path d="M150 70 H176 M360 70 H386 M540 70 H566" stroke="currentColor" stroke-width="1.5" fill="none"/>
<text x="380" y="132" text-anchor="middle" class="docs-diagram-muted">deterministic: the runtime is scrubbed to the mapped time, never autoplayed</text>
</svg>
<figcaption>One frame of a vector animation clip.</figcaption>
</figure>

- **Import.** `.lottie` packages and `.riv` files are recognised by extension (Rive via `@rive-app/canvas`). A `.json` file becomes `type: 'lottie'` only when `lottieJsonSniffer.ts` positively identifies Lottie structure; arbitrary JSON is never treated as animation. `naturalDuration`, frame rate, dimensions, artboard, animation, state machine and view-model names are extracted at import (`lottieMetadata.ts`, `riveMetadata.ts`).
- **Runtimes.** `VectorAnimationRuntimeManager.ts` routes to `LottieRuntimeManager.ts` or `RiveRuntimeManager.ts`. Runtime canvases are admitted through the timeline runtime coordinator before creation; preparation can be refused when the resource policy has no capacity. The canvas uses the imported size or the clip's render-resolution override (16–8192 per side).
- **Time mapping.** Timeline time is mapped to a source time inside the clip's in/out window: loop (`loop` or `endBehavior: 'loop'`) wraps it, bounce modes use a cycle of twice the window and mirror the second half, reverse modes and a reversed clip flip it, and `endBehavior: 'clear'` returns no frame after the cycle. Lottie resolves a target frame; Rive scrubs the selected animation time. Preview and export therefore render the same frames.
- **States and inputs.** Lottie state overrides and Rive states use stepped `lottieState.{stateMachine}` keyframes (named states are discrete strings, so no Bézier curves). Boolean and numeric state-machine inputs are keyframe properties; their interpolated values are applied before the frame is drawn. String inputs are static; triggers are not timeline controls.
- **Data Binding (Rive).** Numeric, integer, boolean and colour view-model properties are `riveData.{property}` keyframe properties applied before draw; string and enum properties are static clip settings.
- **Events.** Rive events are subscribed through `EventType.RiveEvent` with automatic side effects disabled; they are logged, never open URLs or run browser actions.
- **Assets.** Rive image, font and audio assets come from the file or the Rive CDN fallback, which stays enabled.
- **Uploads.** The runtime canvas is marked dynamic, so `TextureManager` re-uploads it every frame instead of caching the first frame.

## Key files

| File | Role |
|---|---|
| `src/services/vectorAnimation/VectorAnimationRuntimeManager.ts` | routing, admission |
| `src/services/vectorAnimation/LottieRuntimeManager.ts` | Lottie playback and time mapping |
| `src/services/vectorAnimation/RiveRuntimeManager.ts` | Rive playback, inputs, data binding |
| `src/services/vectorAnimation/lottieJsonSniffer.ts` | JSON detection |
| `src/services/vectorAnimation/lottieMetadata.ts`, `riveMetadata.ts` | import metadata |
| `src/services/vectorAnimation/riveRuntime/` | Rive loop and time planning, settings mapping |
| `src/services/vectorAnimation/vectorRuntimeReporting.ts` | runtime refusal reports |
| `src/types/vectorAnimation.ts` | clip settings and defaults |
| `src/components/panels/properties/LottieTab.tsx` | Lottie / Rive tab |
| `src/components/panels/properties/lottieTab/` | tab sections and interactions |

## Contracts and invariants

- Defaults (`DEFAULT_VECTOR_ANIMATION_CLIP_SETTINGS`): `loop: false`, `endBehavior: 'hold'`, `playbackMode: 'forward'`, `fit: 'contain'`.
- Saved with the project: media-level vector metadata, the clip's `vectorAnimationSettings` (playback mode, render resolution, artboard, animation, state machine, static state override, state keyframes, input values, view model and instance, data-binding values) and the clip type `lottie` or `rive`. Clipboard payloads and nested-composition clip data carry the same settings.
- On load the runtime is recreated from the file, the copied `Raw/` media or a recovered file handle. Without any of them the clip goes through the normal relink flow. The media-store refresh recreates a missing object URL from a retained `File`; vector items get no generated Media panel thumbnail.
- Loop-enabled clips may be extended past their source duration on the right trim edge. The clip bar shows the Lottie or Rive icon; `L` and `R` badges mean a linked group and a reversed clip.
- Export output is rasterized; there is no vector-native export target.
- The render-resolution link (**1:1**, on by default) writes the typed value into both width and height; values outside 16–8192 are dropped and the imported size is used.

## Tests

- `tests/unit/vectorAnimation.test.ts` – import detection, time mapping, bounce and end behaviour, states, inputs, data binding.
- `tests/unit/vectorRuntimeReporting.test.ts` – runtime reporting.
- `tests/unit/vectorUserActionDataOnly.test.ts` – creating Lottie and Rive clips.

## Debugging

- `Logger.enable('LottieRuntime,RiveRuntime,LottieMetadata,RiveMetadata')` shows runtime creation, load failures, Rive events and metadata extraction. `vectorRuntimeReporting.ts` reports a runtime the coordinator refused.
- A clip that shows nothing after its end has `endBehavior: 'clear'`; one that freezes on the last frame has `hold`.
