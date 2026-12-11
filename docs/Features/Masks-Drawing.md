# Draw and edit masks

How to draw a mask and shape it in the Preview. First steps: [Masks](./Masks.md).

<figure class="docs-shot docs-clip">
<video src="assets/masks/clips/masks-pen-draw.mp4" poster="assets/masks/clips/masks-pen-draw.webp" width="1280" height="564" autoplay muted loop playsinline preload="none" aria-label="Screen recording: with the Pen Tool, the pointer clicks four points around the dancer, drags once to pull out curve handles, then clicks the first point and the outline closes"></video>
<figcaption>1 — Pen Tool. 2 — Click the first point to close the outline.</figcaption>
</figure>

All drawing happens in the Preview while the **Masks** tab in **Properties** is open. Points can lie outside the picture, in the grey area around it.

## Draw a mask

The tools sit at the top of the Masks tab.

**Pen Tool** (**P**) – click to set points, one after another. Drag while you click to pull out curve handles; hold **Shift** to turn the handle in 45° steps, **Alt** for a handle on one side only. Click the first point, or press **Enter**, to close the outline; that needs at least three points. Near an existing edge the pen shows where a new point would go, and a click puts it there.

**Draw Rectangle** (**R**) and **Draw Ellipse** (**E**) – drag a box in the Preview.

**Add rectangle mask** and **Add ellipse mask** – add a ready shape without drawing: a rectangle with a small margin to the clip's edges, or a centred ellipse.

**R**, **E** and **P** work while the Masks tab is open. With the **Tools** panel open they also work after you click into the Preview.

## Edit in the Preview

<figure class="docs-shot docs-clip">
<video src="assets/masks/clips/masks-rect-edit.mp4" poster="assets/masks/clips/masks-rect-edit.webp" width="1280" height="564" autoplay muted loop playsinline preload="none" aria-label="Screen recording: on a rectangle mask around the dancer, the pointer drags one corner point so one side leans, drags that side with Shift and it stands straight again, then drags inside the mask and the whole mask moves"></video>
<figcaption>1 — Points: drag one. 2 — Edges: Shift keeps one straight. 3 — The whole mask: drag inside to move it.</figcaption>
</figure>

**Points** – click a point to select it, drag to move it. Drag one of several selected points to move them all. **Ctrl** (**Cmd** on a Mac) while dragging a point scales the whole shape around its middle; ellipses stay ellipses and rectangles stay rectangles. Add **Shift** to scale only along one direction.

**Curve handles** – drag a handle to bend the curve; **Shift** turns it in 45° steps, **Alt** moves it alone. **Shift** while dragging a point scales both of its handles. Double-click a point, or press **B**, to switch it between a corner, linked handles and split handles.

**Edges** – click an edge to select it, for its own feather ([Edge Feather](./Masks-Settings.md#edge)). Drag an edge to move both of its points. **Shift** makes it straight, horizontal or vertical; **Ctrl** (**Cmd**) lines up the neighbouring edges. Click an edge with the pen to add a point there.

**The whole mask** – drag inside the mask to move it. Double-click inside it for a grey dashed box around the mask: drag a corner to scale the whole outline, with **Shift** to keep its proportions.

**Rotation handle** – the round handle near the top right corner of the mask. Drag it to turn the mask; **Shift** turns in 15° steps.

**Empty space** – a click there clears the selection.

The Preview follows every drag live. The change is saved, keyed and undoable as one step when you let go.

## Zoom in for fine work

Press **Tab**. In the Masks tab this switches the Preview to navigation only: the wheel zooms and **Alt**-drag or the middle mouse button pans, while the clip itself cannot be moved by mistake. Outlines and points keep their size on screen at any zoom. Points that lie close together get smaller, and grow again when you zoom in.

## Keys

| Key | Does |
|---|---|
| **P**, **R**, **E** | Pen, rectangle, ellipse |
| **V** | edit the path of the active mask |
| **Enter** | close the open outline |
| **Alt+I** | invert the active mask |
| **Alt+H** | show or hide its outline |
| **B** | corner, linked or split handles |
| **Ctrl+A** | select all points of the mask |
| **Delete** | delete the selected points |
| arrow keys | nudge selected points; **Shift** further, **Alt** finer |
| **Ctrl+C**, **Ctrl+V** | copy the active mask, paste it to the selected clip |
| **Escape** | stop drawing |
| **Tab** | navigation only, for zoom and pan |

On a Mac use **Cmd** for **Ctrl**. All keys can be changed: [Keyboard shortcuts](./Keyboard-Shortcuts.md#options).

## Limits

- The outline is visible only while the Masks tab is open.
- A pen outline needs three points before it can close. An open outline cuts nothing.

## Technical details

Points are stored in the clip's own picture, before its transform, so a mask stays on the clip when it moves or turns. More: [Masks internals](./Masks-Internals.md).
