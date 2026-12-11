# Stage output: projectors, slices and warp

Send your picture to projectors and screens on stage. Each output is a window you drag to a projector and make full screen. In the **Output Manager** you choose what each output shows, cut the picture into **Slices**, bend each slice onto its surface by its four corners, and black out parts with a **Mask**.

For one projector without slicing, [More previews and screens](./Preview-Screens.md#a-projector-or-a-second-screen) is all you need. You need a computer with the projectors connected as extra screens, and a browser that may open pop-up windows for this site.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Output Manager window: at the left the list with Output 1 and under it Slice 1, Slice 2 and Mask 1, at the right a large view of the output on the Output tab, where the corners of the selected Slice 2 are pulled into a trapezoid](assets/stage-output/output-manager.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 625" aria-hidden="true" focusable="false">
<defs><marker id="output-manager-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M937 72 L853 72" marker-end="url(#output-manager-arrow)" />
<circle class="docs-shot-number" cx="937" cy="72" r="18" /><text x="937" y="72" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M955 155 L871 155" marker-end="url(#output-manager-arrow)" />
<circle class="docs-shot-number" cx="955" cy="155" r="18" /><text x="955" y="155" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M959 194 L875 194" marker-end="url(#output-manager-arrow)" />
<circle class="docs-shot-number" cx="959" cy="194" r="18" /><text x="959" y="194" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Output Manager: one list of outputs, a large view of the selected one. 2 — Slices: parts of the picture, each with its own four corners. 3 — Mask: blacks out part of the output.</figcaption>
</figure>

## Try it

1. Choose **Output → New Output Window**. A window opens with your picture.
2. Drag it onto the projector's screen and press **Fullscreen** in it.
3. Choose **Output → Open Output Manager**. Your output is in the list on the right; click it.
4. Press **+ Slice**. On the **Output** tab, drag the slice's four corners until the picture fits the surface you project on.
5. Press **Save & Exit**.

For one projector without slices, steps 1 and 2 are enough. The output follows what you see in the preview.

## Options

### Output windows

**New Output Window** – in the **Output** menu, or **+ Output** in the Output Manager. Opens a window at a random place over the editor, away from its centre, showing the open composition. The window keeps the shape of your composition when you resize it.

**Fullscreen** – the button in the output window. Fills the screen the window sits on. **Esc** leaves full screen, as everywhere in the browser.

**Active Outputs** – the **Output** menu lists your outputs by name, for reading only.

After a reload of the editor, outputs that are still open connect again. A window you closed stays in the Output Manager in grey, with its place and size remembered.

### The Output Manager

**Open Output Manager** in the **Output** menu opens it as a window of its own; put it on your control screen. The list on the right holds your outputs, the large view on the left shows the selected one.

**Outputs** – one row per output.

- **The name** – double-click it to rename the output. New outputs are named *Output* followed by a long number.
- **What it shows** – the button with the arrow. **Active Composition** follows the composition open in the editor. A composition by name always shows that composition, whatever you open. **Slot 1**, **Slot 2** and so on show what layer A, B and so on of the [Slot Grid](./Slot-Grid.md) plays now, with the composition's name in brackets or **(Empty)**.
- **ON** / **OFF** – pauses the output without closing its window.
- **X** – closes the output window. The row stays in grey with **Restore**, which opens the window again at its old place, and **Remove**, which deletes the row.

**+ Slice** and **+ Mask** – add a slice or a mask to the selected output. Greyed out until you select an output.

**Save & Exit** – saves the setup and closes the Output Manager. Your changes are also saved a moment after each one.

The view zooms with the mouse wheel around the pointer, from 25 to 500 %. Drag with the middle mouse button to move it; double-click to go back to 100 %. The zoom shows at the bottom.

### Slices

A slice takes one part of your picture and puts it onto one part of the projector's image. With two slices you can feed two walls from one projector, or one long picture across two screens.

**Input** and **Output** – the two tabs above the view. Start on **Output** (the default).

- **Output** – drag the four corners to where the slice lands in the projector's image. Pull them into any four-sided shape to fit a wall seen at an angle.
- **Input** – drag the four corners around the part of your picture the slice takes. The corners stay inside the picture.

Right-click a slice in the view: **Match Input Shape** gives its output the shape of its input, **Match Output Shape** the other way round. Use it after placing one side carefully.

Under each output, its slices and masks are listed with **ON** / **OFF**, **Reset** (corners back to the full picture) and **Del**. Double-click a name to rename it. Drag a row by **⠿** to change the order.

Without anything switched **ON** in its list, an output shows the whole picture. As soon as one slice or mask is on, the output starts from black and shows only its slices.

### Masks

**Mask** – a four-cornered shape on the output that turns its part black. Use it to keep light off a door, a pillar or the edge of a screen. Drag its corners on the **Output** tab; on the **Input** tab it is a dashed outline only. A mask needs at least one slice: masks alone leave the output black. **Reset** on a mask makes it cover the whole picture, so with its inside blacked out the output goes black.

**Inv** – which side goes black. A new mask blacks out its inside. Press **Inv** to black out everything outside it instead. The tooltip says which way it is set.

The list is drawn from top to bottom, so a row lower in the list lies on top. Keep masks at the bottom to cover every slice.

## On a phone

The phone editor has the same outputs, slices and masks in landscape: [Phone editor](./Phone-Editor.md#landscape-editors). It saves the setup for the Output Manager on the computer.

## Limits

- Each slice bends by its four corners only. There is no finer grid for curved surfaces.
- Outputs, slices and masks belong to the project by name and stay in this browser. Another computer or a renamed project starts without them.
- When the browser blocks pop-ups, the editor says so for an output window. Allow pop-ups for this site and try again.
- The browser decides where a window opens; place each output on its projector once, then the editor remembers it.
- **Fullscreen** after a reload may need one click in the window, because browsers allow full screen only after a click.

## Technical details

Outputs are render targets; slices and masks come from the slice store and are drawn by the slice pipeline. See [Preview internals: output windows](./Preview-Internals.md#output-windows) and [Output routing](./Preview-Internals.md#output-routing), and [Output menu details](./UI-Panels-Internals.md#output-menu-details).
