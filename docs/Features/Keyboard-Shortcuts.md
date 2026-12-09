# Keyboard Shortcuts

[<- Back to Index](./README.md)

Current shortcut bindings are routed through `shortcutRegistry`, so presets and per-action overrides update live from Settings.

Settings search matches action names, categories (including Masking), and current
key bindings. Search for `Ctrl+S`, `Cmd+S`, `Space`, or `ArrowRight`; changing a
preset or a custom binding updates the search results immediately.

---

## Presets

MasterSelects ships with 6 presets:

- MasterSelects
- Premiere Pro
- DaVinci Resolve
- Final Cut Pro
- After Effects
- Beginner

`Beginner` currently matches `MasterSelects`.

### Preset Differences

| Action | MasterSelects / Beginner | Premiere Pro | DaVinci Resolve | Final Cut Pro | After Effects |
|--------|--------------------------|--------------|-----------------|---------------|---------------|
| Loop | `Shift+L` | `Ctrl+L` | `Ctrl+/` | `Ctrl+L` | none |
| Reverse / pause / forward | `J` / `K` / `L` | `J` / `K` / `L` | `J` / `K` / `L` | `J` / `K` / `L` | none |
| Select tool | `V` | `V` | `A` | `A` | `V` |
| Cut tool | `C` | `C` | `B` | `B` | none |
| Split at playhead | `Shift+C` | `Ctrl+K` | `Ctrl+B` | `Ctrl+B` | `Ctrl+Shift+D` |
| Set In / Out | `I` / `O` | `I` / `O` | `I` / `O` | `I` / `O` | `B` / `N` |
| Clear In/Out | `X` | `Ctrl+Shift+X` | `Alt+X` | `Alt+X` | none |
| Frame step | `Left/Right` | `Left/Right` | `Left/Right` | `Left/Right` | `PageUp/PageDown` or `Ctrl+Left/Right` |
| Add marker | `M` | `M` | `M` | `M` | `Numpad*` or `Shift+8` |
| Delete | `Delete` or `Backspace` | `Delete` or `Backspace` | `Delete` or `Backspace` | `Delete` or `Backspace` | `Delete` |
| Next / previous blend mode | `+` / `-` | `+` / `-` | `+` / `-` | `+` / `-` | `Shift+=` / `Shift+-` |
| New project | `Ctrl+N` | `Ctrl+Alt+N` | none | `Ctrl+N` | `Ctrl+Alt+N` |
| Open project | `Ctrl+O` | `Ctrl+O` | none | `Ctrl+O` | `Ctrl+O` |
| Save | `Ctrl+S` | `Ctrl+S` | `Ctrl+S` | none | `Ctrl+S` |
| Save As | `Ctrl+Shift+S` | `Ctrl+Shift+S` | `Ctrl+Shift+S` | none | `Ctrl+Shift+S` |
| Redo | `Ctrl+Shift+Z` or `Ctrl+Y` | `Ctrl+Shift+Z` | `Ctrl+Shift+Z` | `Ctrl+Shift+Z` | `Ctrl+Shift+Z` |

On Mac, `Ctrl` maps to `Cmd` and `Alt` maps to `Option`.

---

## Current Bindings

### Playback

- `Space` toggles play/pause.
- `J` reverses playback.
- `K` pauses playback.
- `L` plays forward.
- `Shift+L` toggles loop playback in the default preset. The loop buttons in the timeline and the
  preview name the binding of the active preset in their tooltip (and none when it is unbound).
  Each composition keeps its loop toggle when the project is reopened.
- `I` sets the in point at the playhead.
- `O` sets the out point at the playhead.
- `X` clears in/out in the default preset.

### Navigation

- `Shift+Scroll` pans horizontally.
- `Ctrl+Scroll` or `Alt+Scroll` zooms the timeline around the mouse pointer; **Preferences -> General -> Timeline -> Zoom Anchor** can switch it to the playhead.
- `Ctrl+Shift+Scroll` or `Cmd+Shift+Scroll` toggles slot-grid view.
- `Left` and `Right` arrows step one frame at a time.

### Editing

- `C` selects the Blade tool in the default preset.
- `Escape` exits cut mode.
- `A` and `T` cycle the selection and trim tools. With `Shift` they cycle backwards, unless you bind that combination to something else.
- `Shift+C` splits the clip at the playhead in the default preset.
- `Ctrl+C` copies selected keyframes when any are selected; otherwise it copies selected clips.
- `Ctrl+V` pastes keyframes when the clipboard contains keyframes; otherwise it pastes clips.
- `Delete` / `Backspace` removes selected keyframes first, then clips.
- `M` adds a marker at the playhead.
- `Ctrl+G` groups the selected track headers (or the tracks of the selected clips) into a [track group](./Track-Groups.md).
- `Ctrl+Shift+G` dissolves the selected track group, or takes the selected tracks out of their group.
- `Alt+R` marks a region in the selected clip: sound in Audio Focus with Detailed or Spectral Audio, a bake region in Video Focus. In and Out limit it.

### Selection

- Click selects a single clip.
- `Shift+Click` adds or removes only the clicked clip, without its linked partner.
- Normal click on a linked video clip selects the linked audio clip too.
- `Alt+drag` moves only the clip you drag; its linked sound or picture stays where it is.

### Keyframes

- Click a diamond to select a keyframe.
- `Shift+Click` adds or removes keyframes from the selection.
- `Shift+drag` snaps a timeline diamond to other keyframes of the clip; in the curve editor it keeps the movement to one axis.
- Right-click a keyframe to change easing.

### Blend Modes

- `+` or `Numpad+` advances the blend mode on the selected clip(s).
- `-` or `Numpad-` moves to the previous blend mode.
- In After Effects preset mode, the blend-mode bindings follow the AE-style `Shift+=` / `Shift+-` layout.

### Project

- `Ctrl+N` creates a new project in presets that expose it.
- `Ctrl+O` opens a project in presets that expose it.
- `Ctrl+S` saves the current project.
- `Ctrl+Shift+S` saves as a new project name.
- `Ctrl+Z` undoes the last action.
- `Ctrl+Shift+Z` redoes the last action.
- `Ctrl+Y` is available in the default preset only.

### Preview

- `Tab` toggles preview edit mode on the focused editable preview, or on the first editable preview when no preview has focus.
- `Shift+R` toggles the pixel rulers on the focused preview, or on the first editable preview when no preview has focus.

### Tools

Tool keys act on the surface clicked last, the Preview canvas or the Timeline (see [The Tools strip](./UI-Layouts.md#the-tools-strip)):

- `V` selects Move on the canvas, or the Select tool in the Timeline.
- `H` selects the Hand tool and `Z` the Zoom tool of the target surface (new default bindings).
- `T` selects the canvas Text tool while a Tools panel is open and the canvas is the target; otherwise it stays the Timeline trim group.
- `R`, `E` and `P` start a rectangle, ellipse or pen mask on the selected layer from the Tools panel, as they do in the Masks tab.
- Canvas tool keys only work while a Tools panel is open, so layouts without one keep their earlier key behavior apart from `H` and `Z`.
- `1`, `2`, `3`, and `4` highlight the matching slot in the multi-preview panel, or switch cameras while [Multicam](./Timeline-Multicam.md) cut mode is on.

### Panels

- The German-layout umlaut key toggles fullscreen for the hovered dock tab.
- `G` toggles the timeline between timeline and graph view.

### Masking

When the Mask panel is active, the default preset provides `P` (pen), `V` (edit path), `R` (rectangle), `E` (ellipse), `Enter` (close path), `Alt+I` (invert), `Alt+H` (toggle outline), `Ctrl+A` (select all vertices), and `B` (toggle selected vertex handles).

---

## Context-Specific Behavior

### Timeline Keyframes

- `Ctrl+C` / `Ctrl+V` obey the keyframe clipboard first.
- Paste uses the selected clip when exactly one clip is selected; otherwise it falls back to the original clip from the copied keyframes.

### Preview Edit Mode

- `Tab` only works when the preview source is editable.
- The preview panel ignores the shortcut when showing a non-editable source monitor.
- In camera edit mode, `1`, `2`, `3`, and `4` animate only the focused/first edit preview between Front, Side, Top, and Camera view.
- `Escape` closes an open Source Monitor when text entry does not own the key.

### Docking

- `Escape` also cancels panel drag operations in the dock container.

### Inputs

- Text inputs, textareas, content-editable regions, and ARIA textboxes retain keyboard ownership.
- A primary pointer press outside the currently focused control releases that old focus before editor surfaces handle the gesture. This prevents controls whose pointer handlers cancel the browser default from retaining stale focus.
- Global shortcut actions claim each key event at most once. `Space` controls the hovered playable Source Monitor; everywhere else it controls timeline playback. Text entry and target handlers that already consumed the event still take precedence.
- Timeline or Source Monitor transport claims release stale focused controls before handling `Space`, preventing native button activation from the same key press. `Enter` remains with deliberately focused controls.
- Directional keys remain with deliberately focused native or ARIA controls such as sliders, selects, and tab lists, independent of user shortcut remapping.
- Non-conflicting global shortcuts keep the current keyboard focus, preserving the user's place in the Tab order.
- Visible focus rings remain enabled for genuine keyboard navigation; the focus policy does not hide outlines with CSS.
- Save / Save As still prevent the browser default save dialog even when focus is inside an input.

---

## Customization

- Shortcuts can be changed in `Preferences -> Shortcuts`.
- Each action can be assigned one recorded combo; preset maps can provide multiple combos.
- Conflicts are detected live in the UI.
- Custom named presets are saved locally.
- Resetting to a preset clears manual overrides.

---

## Input Display

Preferences -> General -> Input Display can show recent key presses, mouse clicks, mouse drags, and wheel gestures as a large overlay near the bottom-left of the app.

- The overlay can be toggled on or off.
- The size slider persists locally.
- Moving the size slider shows a live mock overlay in the real screen position.
- Mouse clicks show the mouse icon without a click text label.
- Drag input is distinguished from a simple click after the pointer moves past a small threshold and remains visible until the drag ends.
- Wheel input shows scroll up, down, left, or right and stays as one continuous overlay while scrolling continues.
- Held keys are combined with pointer input, so combinations such as `Shift + Left Drag` or `Ctrl + Scroll Up` are visible.

---

## Related Docs

- [Timeline](./Timeline.md)
- [Keyframes](./Keyframes.md)
- [Preview](./Preview.md)
- [Effects](./Effects.md)
