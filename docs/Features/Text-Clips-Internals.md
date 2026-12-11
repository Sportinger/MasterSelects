# Text clips internals

For developers and agents. User docs: [Text clips](./Text-Clips.md) and [The Text tab](./Text-Clips-Options.md). Captions built on text clips: [Dynamic Captions](./Captions.md).

## Architecture

A text clip is a `TimelineClip` with `source.type: 'text'` and a `textProperties` object (`TextClipProperties`, `src/types/text.ts`). Its picture is a Canvas2D raster that the compositor samples like any other canvas source, so effects, masks, transforms, blend modes, nested compositions and export need no text-specific path.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Text clip render flow: text properties and keyframes go into renderTextFrame, then the Canvas2D text renderer, then a canvas, then the texture manager and the compositor">
<rect class="docs-diagram-clip" x="10" y="40" width="130" height="60" rx="6"/>
<text x="75" y="66" text-anchor="middle">textProperties</text>
<text x="75" y="86" text-anchor="middle">+ text.* keys</text>
<rect class="docs-diagram-clip--alt" x="170" y="40" width="140" height="60" rx="6"/>
<text x="240" y="66" text-anchor="middle">renderTextFrame</text>
<text x="240" y="86" text-anchor="middle">tokens · reveal</text>
<rect class="docs-diagram-clip" x="340" y="40" width="130" height="60" rx="6"/>
<text x="405" y="66" text-anchor="middle">textRenderer</text>
<text x="405" y="86" text-anchor="middle">Canvas2D</text>
<rect class="docs-diagram-clip" x="500" y="40" width="110" height="60" rx="6"/>
<text x="555" y="66" text-anchor="middle">canvas</text>
<text x="555" y="86" text-anchor="middle">(maybe cropped)</text>
<rect class="docs-diagram-clip" x="640" y="40" width="110" height="60" rx="6"/>
<text x="695" y="66" text-anchor="middle">Texture</text>
<text x="695" y="86" text-anchor="middle">→ Compositor</text>
<path d="M140 70 H166 M310 70 H336 M470 70 H496 M610 70 H636" stroke="currentColor" stroke-width="1.5" fill="none"/>
<text x="380" y="132" text-anchor="middle" class="docs-diagram-muted">preview, nested compositions, node previews and export share this path</text>
</svg>
<figcaption>One frame of a text clip, from its stored properties to the compositor.</figcaption>
</figure>

- **Creation.** `addTextClip` (`textClipSlice.ts`) refuses tracks that are not video tracks, renders the first raster at the active composition size, then commits the clip inside the caller's editor transaction (an AI tool, a phone title session) or as one revision of its own. New clips last `DEFAULT_TEXT_DURATION` (5 s), say `Enter text` and get an area-text box the size of the composition (`getInitialTextProperties`).
- **Per frame.** `renderTextFrame` (`src/services/text/textFrameRuntime.ts`) samples the `text.*` keyframes (`sampleTextProperties`, clamped by `TEXT_NUMERIC_PARAMETERS`), formats `{value}` tokens (`textValueTemplate.ts`) with the own Value or a linked clip's property (`textValueLink.ts`), applies the reveal plan (`textReveal.ts`) and the keyed bounds path, and draws through `textRenderer.ts`. A clip re-rasterizes only when the formatted string or its styling changes; static rasters (thumbnails, inactive compositions) print the base Value.
- **Layout.** `src/services/textLayoutEngine/` measures and wraps. With area text on, lines wrap inside the bounds polygon, using the polygon's width at each line's baseline (`textShapeWrapping.ts`), so slanted bounds wrap along their sides. With area text off, only hard line breaks count and the block is placed in the frame (50 px margin for left/right alignment).
- **Nested crop.** Text inside a nested composition is render-only, so its raster keeps only the pixels the text covers (glyph, outline and shadow bounds plus a margin). `textCanvasFrameRegistry.ts` records where that crop sits in the composition-sized source; the compositor samples it through a texture rect, and passes that read a whole source (effects, colour correction, edge fill, 3D planes, worker previews) get a composition-sized copy (`getFullFrameCanvas`). Path text, captions and text covering most of the frame stay full size.
- **Uploads.** Static text uploads to the GPU only when its raster changes; animated text stops re-rasterizing once its keyframes hold. System fonts such as Arial count as ready, so held frames with them stay cached.
- **Fonts.** `googleFontsService.ts` lists 52 Google families (`POPULAR_FONTS`); the default `Arial` is a system font outside that list, so the Font select shows the first entry for it and loads them by injecting the Google Fonts CSS and awaiting `document.fonts.load(...)`. A raster drawn before its font arrived (undo/redo, transitions, animated frames, edits) is redrawn once it loads (`textFontRefresh.ts`): the layer cache and compositor bindings are invalidated and a frame is requested.
- **Preview editing.** `TextPreviewEditor.tsx` with `src/components/preview/textPreview/` draws the bounds editor in Edit mode. Corner drags resize rectangularly; Ctrl/⌘ moves one vertex freely; edge drags move a side; an edge double-click straightens it; Ctrl/⌘ inside moves the whole path; Shift snaps to the canvas edges and centre guides. It is off during playback, in the source monitor, in scene and in mask navigation.
- **Selection editing.** `textSelectionEditing.ts` applies Text tab edits to every selected, unlocked 2D text clip: numeric edits add the active clip's delta (each result clamped), discrete values are copied, a font change keeps each clip's weight or picks the nearest available one. `text` and `valueLink` stay per clip. One group edit is one undo step, a numeric drag too. The node inspector keeps its single-clip scope.
- **Nodes.** `textNodeStages.ts` assigns the content, typography, layout, fill, stroke and shadow fields to stages (Text Content, Typography, Text Layout, Fill, Stroke, Shadow, Text Render); the Text tab sections, graph ports and the reusable text presets (`textNodePresets.ts`, `localStorage['masterselects.text-node-presets.v1']`) use the same table. Reveal, Value and `valueLink` have no stage; the Reveal section shows only in the full Text tab.
- **Typing together.** In a shared project with the `text` collaboration part (`COLLAB_FEATURES` in `wrangler.toml`: on in `[env.preview.vars]`, off in `[env.production.vars]`, so off on masterselects.com), `textProperties.textCrdt` (and `text3DProperties.textCrdt`) hold the merge state beside the plain text; fields use `useSharedTextDraft`. Without the part, a shared project keeps the text written last; `LaterTextWinsHint` appears only in a room that has the part but has not switched its rules yet. Protocol: [Collaboration protocol, Shared text](./Collaboration-Protocol.md#shared-text).

## Key files

| File | Role |
|---|---|
| `src/stores/timeline/textClipSlice.ts` | create, update, rescale text clips |
| `src/stores/timeline/constants.ts` | `DEFAULT_TEXT_PROPERTIES` |
| `src/types/text.ts` | `TextClipProperties`, reveal modes |
| `src/services/text/textAnimation.ts` | numeric parameters, limits, sampling |
| `src/services/text/textFrameRuntime.ts` | `renderTextFrame` |
| `src/services/text/textValueTemplate.ts` | `{value}`, `{time}`, `{frame}`, `{timecode}` |
| `src/services/text/textReveal.ts` | Typewriter, Decode, Fade, Rise |
| `src/services/textRenderer.ts` | Canvas2D drawing |
| `src/services/textLayoutEngine/` | measuring, wrapping, bounds |
| `src/services/text/textCanvasFrameRegistry.ts` | cropped nested rasters |
| `src/services/text/textFontRefresh.ts` | redraw after a font loads |
| `src/services/googleFontsService.ts` | font list and loading |
| `src/components/panels/TextTab.tsx` | the Text tab |
| `src/components/panels/properties/textSelectionEditing.ts` | multi-clip edits |
| `src/components/preview/TextPreviewEditor.tsx` | bounds editor in the preview |
| `src/services/aiTools/definitions/text.ts` | AI tool schemas |

## Contracts and invariants

- `TEXT_NUMERIC_PARAMETERS` is the single table of label, limits, step and fallback for every keyable text number. Controls, keyframes, AI tools and renderers clamp through `normalizeTextValue`; a non-finite value becomes the fallback.
- Keyable paths are `text.<parameter>` (`text.fontSize`, `text.reveal`, `text.value` …) plus the text-bounds path property (`createTextBoundsPathProperty`). Font, colours, alignment, reveal mode and cursor are not keyable.
- Unknown `{…}` tokens stay literal. `{value:N}` takes 0–6 decimals; `{frame}` and `{timecode}` use the composition frame rate (30 when unknown). A `valueLink` to a missing clip falls back to the own Value.
- The bounds are stored as `textBounds` (mask-style vertices) plus `boxX`, `boxY`, `boxWidth`, `boxHeight` as a fallback. Width and height are at least 24 px. Text is laid out at the active composition resolution; a resolution change rescales the box during the edit, and a loaded project recreates the canvas from the stored properties at that resolution.
- A new clip asks the preview for a frame only once it is in the timeline store, and that request survives skipped frames ([GPU Engine: Render Loop](./GPU-Engine.md#render-loop)). Its first frame never shows another clip's raster: when the upload is not ready, the preview leaves the layer out for that frame and retries for about one second.
- Paused previews with only static text, images or solids redraw once when asked and return to idle; editing text still refreshes at once.
- Text on a path (`pathEnabled`, `pathPoints`) is drawn by the renderer and settable through the AI tools; the Text tab has no control for it.

## Tests

- `tests/unit/textAnimation.test.ts` – limits, sampling and keyframe clamping.
- `tests/unit/textValueTemplate.test.ts` – token formatting.
- `tests/unit/textLayout.test.ts` – wrapping, slanted bounds, alignment.
- `tests/unit/textSelectionEditing.test.ts`, `tests/unit/TextTabSelection.test.tsx` – multi-clip edits.
- `tests/unit/textCanvasFrame.test.ts`, `tests/unit/nestedTextClipRestore.test.ts` – cropped nested rasters.
- `tests/unit/textClipPreviewInvalidation.test.ts` – first frame and font refresh.
- `tests/unit/textRendererFontFamily.test.ts`, `tests/unit/googleFontsService.test.ts` – fonts.
- `tests/unit/textNodeGraph.test.ts`, `tests/unit/textNodePresets.test.ts` – stages and presets.
- `tests/unit/aiToolText.test.ts` – AI text tools.
- `tests/unit/collabText*.test.ts`, `tests/unit/sharedTextCarets.test.tsx` – typing together.

## Debugging

- `Logger.enable('TextClipSlice,TextFontRefresh,GoogleFontsService')` in the browser console.
- `Text font did not load` is logged once per family and weight; the clip keeps its fallback face.
- `Preview raster source is still not ready; the preview leaves it out` names the clip IDs whose raster could not be uploaded within about a second.
- AI tools: `getTextProperties` reads a clip's text settings; `createTextClip`, `updateTextProperties`, `setTextBox` and `addTextBoundsKeyframe` write them (with `pathEnabled` and `pathPoints` for text on a path).
