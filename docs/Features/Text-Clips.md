# Text Clips

A text clip puts a title, a caption or any text into the picture. Add one by right-clicking empty space on a video track → **Add Layer → Text**, then type and style it in the clip's **Text** tab in Properties; animation: [Keyframes](./Keyframes.md), spoken-word captions: [Captions](./Captions.md).

Text clips are drawn to a Canvas2D surface, uploaded as a GPU texture and then treated like any other layer for compositing, effects, masks, transforms and keyframes.

## Creation

- Text clips are added through the timeline text action and require a video track.
- New text clips default to a 5 second duration.
- The default content is `Enter text`.
- New 2D text clips default to area text, with a full-composition paragraph box that supports wrapping and hard line breaks.
- New and edited 2D text clips use the active composition resolution for their text canvas. When that resolution changes, the text bounds and legacy box fields are rescaled during the edit.
- Text clips use `src/services/textRenderer.ts` to generate their canvas content.

## Timeline Appearance

- The clip bar shows a `T` icon and a truncated preview of the text content.
- The preview updates when the underlying text changes.

## Properties Panel

`src/components/panels/TextTab.tsx` exposes:

- Multi-line text input
- Compact font family selection
- Font-weight preview pills with all standard slots visible; unavailable weights are dark and disabled
- Normal/italic style preview pills
- Font size
- Line height
- Letter spacing
- Fill color
- Stroke enable toggle, stroke color, and stroke width
- Horizontal alignment
- Vertical alignment
- Area Text toggle with box X/Y and width/height controls
- Shadow enable toggle, shadow color, shadow offsets, and shadow blur

Text content updates are debounced briefly so typing stays responsive.
Font changes trigger async font loading through `googleFontsService`.
The ordinary Text tab shares the same compact typography controls as Dynamic
Captions without exposing any caption-specific source, timing, line, or word-
highlight settings.
Area-text bounds can be keyframed from the Area Text section.

## Editing selected text clips

The timeline Text inspector applies typography, fill, stroke, paragraph/area-text,
reveal and shadow edits to all selected, unlocked 2D text clips. The active clip
supplies the displayed values. Numeric edits add the same difference to every
clip: sizes 40/60/80 become 50/70/90 when the active size increases by 10.
Each result stays within the control's supported range. Font weight, font style,
colors, alignment and switches use the chosen value for every target. Changing
font family preserves each clip's weight where supported, otherwise choosing the
nearest available weight. Text content and value-token links remain individual.
A selection hint shows how many editable text clips are affected; non-text clips
and locked tracks are excluded, and export locks disable editing.

Animated numeric values use each clip's local playhead time and its existing
keyframe/recording behavior. Numeric and area-bounds keyframe diamonds also apply
to the selection. Group edits undo together; a numeric drag remains one undo step.
The node inspector keeps its explicit single-clip scope.

Hover the closed **Font family** field and use the mouse wheel to step through
fonts and preview them immediately, including on the selected text clips. The
opened list scrolls normally without changing the font until an option is
chosen. Other Text dropdowns do not opt into wheel selection.

## Animated Numbers (`{value}` tokens)

Text content can print a live number that changes every frame, so counters and
speed readouts need one clip instead of many static ones.

| Token | Output |
|---|---|
| `{value}` | Value with up to 2 decimals, trailing zeros trimmed (`6.83`, `1`) |
| `{value:N}` | Value with exactly N decimals (0-6), e.g. `{value:2}` → `1.00` |
| `{value*K:N}` | Value scaled by K first, e.g. `{value*100:0}%` → `683%` |
| `{time}` / `{time:N}` | Clip-local seconds |

Unknown `{...}` text stays literal. The Content section shows:

- **Value**: a keyframeable number (`text.value`) with slider, numeric field
  and keyframe diamond; animate it like any other property for a counting number.
- **Follow**: optionally drive Value from another clip's numeric property at
  the same timeline time (`valueLink: { clipId, property }`), e.g. a video's
  `speed` to show its speed ramp live, or `opacity` / `position.x`. When a link
  is set, the Property picker lists that clip's animatable numeric properties
  and the own Value row is hidden. A missing linked clip falls back to Value.

Formatting happens in `src/services/text/textValueTemplate.ts`; per-frame
resolution (own keyframes or link) happens in `renderTextFrame`
(`src/services/text/textFrameRuntime.ts` + `textValueLink.ts`), which the
preview, nested compositions, node previews, and export share. A template clip
re-rasterizes only when the formatted string or its styling changes. Static
rasters (thumbnails, inactive compositions) print the base Value.

## Preview Editing

When a 2D text clip is selected and the preview is in Edit mode, the preview shows an AE-style text bounds editor over the rendered text.

- Click the active text bounds to type directly in the preview.
- Drag in empty preview space to define a new paragraph bounds rectangle for the selected text clip.
- Drag red vertices to reshape the text bounds.
- Hold Shift while creating, moving, or resizing bounds to snap to the source canvas edges and center guides.
- Hold Ctrl or Command while dragging to move the whole text bounds path.
- The bounds are stored as `textBounds` using mask-style vertices plus legacy `boxX`, `boxY`, `boxWidth`, and `boxHeight` fallback values.
- Preview text editing is disabled during playback, source monitor, scene navigation, and mask navigation.

## Typing together

In a shared project, two or more people can type in the same text at the same time, as in a shared document. It
works in the **Text** tab, in the preview, in the 3D text tab and in the rows of a hook.

- Every keystroke reaches the others at once. When two people type in the same place, both texts stay.
- The others' carets and selections show in the field with their name and color. Your own caret stays on its
  letters when someone types before it.
- **Ctrl+Z** in the field takes back only your own typing; **Ctrl+Shift+Z** or **Ctrl+Y** brings it back. The
  others' typing stays. Undo outside the field reaches your typing in the order you worked.
- Composed input (Japanese, Chinese, accents) is never interrupted: what the others type meanwhile is added when
  you finish the character.

Tip: a project shared before typing together existed switches over the first time someone who may edit opens it.
Everyone else gets a **Reload** note; your edits are kept and sent after the reload. Until then the text field says
that the text typed last replaces the other.

## Rendering

`src/services/textRenderer.ts` renders text with Canvas2D and supports:

- Multi-line text
- Area text wrapping and clipping inside the paragraph bounds
- Shape-aware line wrapping for slanted text bounds, using the available polygon width at each line's Y position
- Left, center, and right alignment
- Top, middle, and bottom vertical alignment
- Letter spacing
- Stroke outlines
- Shadows
- Text-on-path rendering through `pathEnabled` and `pathPoints`

Text inside nested compositions is render-only, so its raster keeps only the pixels the text covers (measured glyph, outline, and shadow bounds plus a small margin) instead of a composition-sized canvas. `src/services/text/textCanvasFrameRegistry.ts` records where that crop sits in the composition-sized source; the compositor samples it through a texture rect, and passes that read a whole source (effects, color correction, edge fill, 3D planes, worker previews) get a composition-sized copy. Path text, captions, and text covering most of the frame stay full-size. A project with hundreds of nested labels therefore no longer holds gigabytes of canvas and GPU memory.

Static text uploads to the GPU only when its raster changes, and animated text stops re-rasterizing once its keyframes hold. System fonts such as Arial count as ready, so held animated frames with them stay cached too.

A new text clip asks the preview for a frame only after it is in the timeline store, and that request survives skipped frames (see [GPU Engine: Render Loop](./GPU-Engine.md#render-loop)). A text raster drawn synchronously before its Google font finished loading (undo/redo, transitions, animated frames, edits) is redrawn once the font arrives (`src/services/text/textFontRefresh.ts`): the layer cache and compositor bindings are invalidated and a frame is requested, so an idle preview does not keep the fallback face. A font that fails to load logs `Text font did not load` once per family and weight.

## Preview details

Paused previews containing only static text, images or solids redraw when requested, then immediately return to idle. Playback, scrubbing, continuously animated effects and video decoder settling retain their render cadence; changing text still refreshes the preview immediately.

A new text clip's first frame never shows another clip's raster. Moving the paused playhead onto a new clip renders it at once instead of waiting behind the GPU fence of the edit that created it, and when a raster's GPU upload is not ready yet the preview stays empty for that frame rather than re-presenting the previous clip's picture. Such a raster gets follow-up frames (about one second at display rate); if it still cannot be uploaded, the preview logs `Preview raster source is still not ready` with the clip IDs.

## Automation

The AI tool surface can create and update editable text clips, set an area-text box, inspect text properties, add text-bounds keyframes, and supply `pathEnabled` and `pathPoints`.

## Fonts

`src/services/googleFontsService.ts` exposes 52 Google Font families across:

- Sans-serif
- Serif
- Display
- Handwriting
- Monospace

Fonts are loaded by injecting Google Fonts CSS and waiting on `document.fonts.load(...)`.

## Serialization

Text clips persist their text properties. On load, the text canvas is recreated from those properties at the active composition resolution.

In a shared project with typing together, `textProperties.textCrdt` (and `text3DProperties.textCrdt` for 3D text)
holds the merge state next to the plain text. The text stays readable without it; how it merges is in
[Collaboration protocol, Shared text](./Collaboration-Protocol.md#shared-text). The fields use
`src/components/collab/sharedText/useSharedTextDraft.ts`.

Relevant files:

- `src/stores/timeline/textClipSlice.ts`
- `src/stores/timeline/constants.ts`
- `src/services/textRenderer.ts`
- `src/services/textLayout.ts`
- `src/components/panels/TextTab.tsx`
- `src/components/preview/TextPreviewEditor.tsx`
- `src/services/aiTools/definitions/text.ts`
- `src/services/aiTools/handlers/text.ts`
- `src/types/index.ts`
