# Keyboard Shortcuts

Keys make the everyday moves fast: play, set In and Out, split, mark. You can switch the whole set to the keys of the editor you know, change single keys, and show your key presses on screen for a tutorial.

## Try it

1. Open **Edit → Settings...** and choose **Shortcuts**.
2. Under **Active Preset**, choose the editor you are used to, such as **Premiere Pro**.
3. Type `split` into **Search shortcuts...**, click the key of **Split at Playhead** and press the key you want.

**Tip:** on a Mac, **Ctrl** on this page means **Cmd** and **Alt** means **Option**; the Settings list shows ⌘ and ⌥.

## The default keys

The keys of the **MasterSelects** preset. A key does nothing while you type in a text field.

### Playback

| Key | Does |
|---|---|
| **Space** | play or pause; over a Source Monitor, plays that |
| **J** / **K** / **L** | play backwards / pause / play forwards |
| **Shift+L** | loop on or off |
| **I** / **O** | set In / Out at the playhead |
| **X** | clear In and Out |
| **←** / **→** | one frame back / forward |

The loop buttons in the timeline and the preview name the loop key of your preset in their tooltip. Each composition keeps its loop setting.

### Editing

| Key | Does |
|---|---|
| **Shift+C** | split the clip at the playhead |
| **M** | marker at the playhead |
| **Delete** or **Backspace** | delete the selected keyframes, else the selected clips |
| **Ctrl+C** / **Ctrl+V** | copy / paste keyframes when keyframes are selected, else clips |
| **Ctrl+Z** | undo |
| **Ctrl+Shift+Z** or **Ctrl+Y** | redo |
| **Ctrl+G** | group the selected tracks ([Track groups](./Track-Groups.md)) |
| **Ctrl+Shift+G** | ungroup |
| **+** / **−** (also on the number pad) | next / previous blend mode of the selected clips |
| **Alt+R** | mark a region in the selected clip |

Pasted keyframes go to the selected clip when exactly one is selected, otherwise back to the clip they came from. **Alt+R** marks sound in Audio Focus with Detailed or Spectral audio, and a bake region in Video Focus; In and Out limit it.

### Tools

| Key | Does |
|---|---|
| **V** | Select tool, or Move on the canvas |
| **C** | Blade; **Esc** leaves it |
| **A** / **T** | cycle the selection / trim tools (**Shift**: backwards) |
| **H** / **Z** | Hand / Zoom |
| **R** / **E** / **P** | rectangle / ellipse / pen mask |

Tool keys act on the place you clicked last, the Preview or the Timeline ([The Tools strip](./UI-Layouts.md#the-tools-strip)). On the canvas, **V**, **H**, **Z**, **T** and the mask keys pick the Move, Hand, Zoom and Text tools and draw masks on the selected layer, but only while a Tools panel is open. Without one, **H** and **Z** pick the timeline's Hand and Zoom, and **T** cycles the trim tools.

### Preview

| Key | Does |
|---|---|
| **Tab** | edit mode on or off |
| **Shift+R** | pixel rulers on or off |
| **1** – **4** | highlight a slot of Multi Preview; in camera edit mode Front, Side, Top, Camera |
| **Esc** | close the Source Monitor |

**Tab** and **Shift+R** act on the preview you clicked, or on the first preview that can be edited. In [Multicam](./Timeline-Multicam.md) cut mode, **1** to **4** switch cameras.

### Masks

While the Masks tab is active: **P** pen, **V** edit the path, **R** rectangle, **E** ellipse, **Enter** close the path, **Alt+I** invert, **Alt+H** outline on or off, **Ctrl+A** select all points, **B** handles of the selected points on or off.

### Panels and project

| Key | Does |
|---|---|
| **G** | timeline or graph view |
| **Ü** | the panel under the mouse fills the window (German keyboard) |
| **Ctrl+N** / **Ctrl+O** | new / open project |
| **Ctrl+S** / **Ctrl+Shift+S** | save / save as |

While you type in a field, **Ctrl+S** does not save; it only keeps the browser's own save dialog from opening. Click outside the field first.

### Mouse

| Mouse | Does |
|---|---|
| **Shift+scroll** | move the timeline sideways |
| **Ctrl+scroll** or **Alt+scroll** | zoom the timeline around the pointer |
| **Ctrl+Shift+scroll** | switch to the [Slot Grid](./Slot-Grid.md) and back |
| **Shift+click** a clip | add or remove only that clip, not its linked partner |
| **Alt+drag** a clip | move it without its linked sound or picture |

A click on a linked video clip selects its sound too. The timeline zooms around the playhead instead when you set **Zoom Anchor** to **Playhead** under **Edit → Settings... → General**. On keyframes: click a diamond to select it, **Shift+click** to add or remove, **Shift+drag** to snap to the clip's other keyframes (in the curve editor it keeps the move on one axis), right-click to change the easing.

## Options

**Edit → Settings... → Shortcuts**, from top to bottom.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Shortcuts page of the settings dialog: Active Preset set to MasterSelects, the Custom Presets group, the search field with split typed in and the Split at Playhead row changed to Ctrl+Alt+K with its reset button](assets/keyboard-shortcuts/shortcuts-settings.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 1144" aria-hidden="true" focusable="false">
<defs><marker id="shortcuts-settings-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M439 184 L355 184" marker-end="url(#shortcuts-settings-arrow)" />
<circle class="docs-shot-number" cx="439" cy="184" r="18" /><text x="439" y="184" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M495 288 L411 288" marker-end="url(#shortcuts-settings-arrow)" />
<circle class="docs-shot-number" cx="495" cy="288" r="18" /><text x="495" y="288" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M620 505 L620 421" marker-end="url(#shortcuts-settings-arrow)" />
<circle class="docs-shot-number" cx="620" cy="505" r="18" /><text x="620" y="505" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M963 403 L963 487" marker-end="url(#shortcuts-settings-arrow)" />
<circle class="docs-shot-number" cx="963" cy="403" r="18" /><text x="963" y="403" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Active Preset: the set of keys you start from. 2 — Custom Presets: your own sets. 3 — Search shortcuts...: find an action or a key. 4 — Reset to preset default: undo your change to one key.</figcaption>
</figure>

**Active Preset** – the set of keys you start from: **MasterSelects** (the default), **Premiere Pro**, **DaVinci Resolve**, **Final Cut Pro**, **After Effects** or **Beginner** (the same keys as MasterSelects). Switching presets clears the keys you changed. How they differ: [below](#where-the-presets-differ).

**Reset All to Preset** – appears with the number of keys you changed, and undoes them all.

**Custom Presets** – type a name and press **Save Current** to keep your whole set. **Load** brings it back on top of the active preset; it then counts as your changes, so **Reset All to Preset** or another preset removes it again. **Delete** removes a custom preset. Custom presets stay in this browser.

**Search shortcuts...** – finds actions by name, by group (such as Masking) or by key: type `Ctrl+S`, `Space` or `ArrowRight`. The list follows your preset and your changes at once.

**The key of an action** – the list below shows every action by group. Click its key; it reads **Press key...**. Press the new key with its modifiers; **Esc** cancels. An action without a key reads **Not set**. When another action already uses the key, the row says **Conflicts with:** and names it. In the MasterSelects set, **V** and **T** show this on purpose: the canvas and the timeline share them. Each action takes one key you record; a preset can give an action two.

**Reset to preset default** – the round arrow beside a changed key brings back the preset's key.

### Where the presets differ

| Action | MasterSelects | Premiere Pro | DaVinci Resolve |
|---|---|---|---|
| Loop | Shift+L | Ctrl+L | Ctrl+/ |
| Select tool | V | V | A |
| Blade | C | C | B |
| Split at playhead | Shift+C | Ctrl+K | Ctrl+B |
| Clear In/Out | X | Ctrl+Shift+X | Alt+X |
| New project | Ctrl+N | Ctrl+Alt+N | – |
| Open project | Ctrl+O | Ctrl+O | – |
| Redo | Ctrl+Shift+Z, Ctrl+Y | Ctrl+Shift+Z | Ctrl+Shift+Z |

| Action | Final Cut Pro | After Effects |
|---|---|---|
| Loop | Ctrl+L | – |
| J / K / L | J / K / L | – |
| Select tool | A | V |
| Blade | B | – |
| Split at playhead | Ctrl+B | Ctrl+Shift+D |
| Set In / Out | I / O | B / N |
| Clear In/Out | Alt+X | – |
| New project | Ctrl+N | Ctrl+Alt+N |
| Frame step | ← / → | Page Up / Page Down, Ctrl+← / Ctrl+→ |
| Add marker | M | Numpad * or Shift+8 |
| Delete | Delete, Backspace | Delete |
| Blend mode | + / − | Shift+= / Shift+− |
| Save / Save as | – | Ctrl+S / Ctrl+Shift+S |
| Redo | Ctrl+Shift+Z | Ctrl+Shift+Z |

All other keys are the same in every preset.

## Input Display

**Edit → Settings... → General → Input Display** shows your key presses, clicks, drags and scrolling in a large overlay at the bottom left of the window. Use it when you record a tutorial.

**Show shortcuts and mouse clicks** – on or off. Default off.

**Size** – how big the overlay is. Moving the slider shows a sample in its real place. 75 to 200 %, default 100 %.

A click shows the mouse symbol. A drag shows once the pointer has moved a little and stays until you let go. Scrolling shows its direction and stays as one note while you scroll. Held keys join the mouse, so **Shift + Left Drag** or **Ctrl + Scroll Up** read as one.

<figure class="docs-shot">

![The editor in the Video layout with two clips on the timeline; at the bottom left the Input Display overlay shows Ctrl and a mouse with its wheel turned up while the timeline zooms in](assets/keyboard-shortcuts/input-display.webp)

<figcaption>The Input Display shows Ctrl + Scroll Up while the timeline zooms.</figcaption>
</figure>

## Limits

- While you type in a text field, keys do nothing. A focused button keeps **Space**, **Enter** and **Tab**; a focused slider, list or tab row keeps the arrow keys.
- In the DaVinci Resolve and Final Cut Pro presets, **A** always picks the Select tool, so only **Shift+A** cycles the selection tools.

## Technical details

Your preset, changed keys, custom presets and the Input Display settings are saved in this browser, not in the project. How keys are matched and who owns a key press: [Keyboard shortcut internals](./Keyboard-Shortcuts-Internals.md).

Related: [Timeline](./Timeline.md) · [Keyframes](./Keyframes.md) · [Preview](./Preview.md) · [Masks](./Masks.md)
