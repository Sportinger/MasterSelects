[Back to Nodes](./Node-Workspace.md)

# Adding nodes

Right-click the empty canvas, type what you need and pick a result. New here? Start with [Build your first node graph](./guides/first-node-graph.md).

<figure class="docs-shot docs-shot--detail">

![The add menu with the search word hue shift; each hit names the place it comes from.](./assets/nodes/add-menu.webp)

<figcaption>1 — Search: finds names, descriptions and other words for the same thing. 2 — Place: where the result lives. Rows marked Effects are finished effects.</figcaption>
</figure>

## Node, node group or effect?

| | What it is | Example |
|---|---|---|
| **Effects** | a complete look | Glow, Kaleidoscope |
| **Node Groups** | a ready-made part of an effect | Contrast Curve, Mirror Repeat |
| **Nodes** | one small step | Add, Clamp, Split Vector |

For a look, take an effect. Nodes and node groups are for changing an effect from the inside, or for building your own.

The search knows other words too: "green screen" finds Chroma Key. Press Enter to take the first hit.

## Where a new node lands

- **An effect** joins the chain of the clip.
- **A node** goes into the effect under the pointer or the one you selected, if it fits there. The tooltip names the place.
- **A node without a place** becomes a free group beside the chain. It does not change the picture until you wire it in or switch it on in the Effects tab.

To put a node into an existing cable inside an effect, right-click that cable and choose the node. It is wired in between. If one side does not fit, that side stays open and the old cable remains.

Adding is one undo step. A locked clip, or one that is being exported, tells you why it refuses.

## Build your own effect

1. Right-click the canvas and choose **Empty Effect**, the last entry.
2. Drag the corner of the frame to make room. Once there is a node inside, the frame follows its content.
3. Add nodes and connect them from the input card to the output card.
4. Wire the group into the chain, or switch it on in the Effects tab.

Loose nodes inside may stay unconnected. Only the path to the output has to be complete.

Change a ready-made node group from the inside and you get your own copy; the same group elsewhere stays as it was.

## Math and value nodes

A math card has **A** and **B** on the left and the result on the right. Choose the operation in the inspector. An input without a cable can be dragged or typed right on the card.

A **Value** card holds one number. In the inspector, **Type** switches between Float and Integer (cuts off the decimals). Its slider runs from −30 to 30, unless the effect or an agent gave it its own range; right-click the number to go back to the default.

**Split Vector** and **Combine Vector** take a colour or a position apart and put it together again. Choose the number of components in the inspector; often the right one is picked when you plug in a cable.

## Save your own effects

1. Select an effect card and open **Effect presets** at the top.
2. Type a name and choose **Save effect copy**.
3. On another clip, choose **Add copy**.

A preset keeps the settings, the nodes inside and their layout. It does not keep keyframes or media files. Copies are independent of each other.

## Show a value in the Effects tab

A Value card can become a slider in the clip's Effects tab, so you can set and keyframe it there without opening the graph. Select the Value card and look at its inspector.

<figure class="docs-shot">

<div class="docs-shot-stage">

![A Value card selected in an Empty Effect; its inspector shows the ticked Effects tab box and the name Strength, and the Effects tab shows Strength as a slider under Graph values.](./assets/nodes/expose-value.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 566" aria-hidden="true" focusable="false">
<defs><marker id="expose-value-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M402 265 L486 265" marker-end="url(#expose-value-arrow)" />
<circle class="docs-shot-number" cx="402" cy="265" r="18" /><text x="402" y="265" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M402 306 L486 306" marker-end="url(#expose-value-arrow)" />
<circle class="docs-shot-number" cx="402" cy="306" r="18" /><text x="402" y="306" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M697 287 L781 287" marker-end="url(#expose-value-arrow)" />
<circle class="docs-shot-number" cx="697" cy="287" r="18" /><text x="697" y="287" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Effects tab: shows the value as a slider in the Effects tab. 2 — Exposed name: the slider's label. 3 — The slider, under Graph values.</figcaption>
</figure>

**Effects tab** puts the value in the Effects tab as a slider with keyframes. It appears under **Graph values**, or under the name of the node group that holds the card, next to its on/off switch if it has one. The slider keeps the card's range, −30 to 30 unless the effect or an agent set another. Untick it and the slider leaves the Effects tab. In picture and 3D graphs its keyframes go too, and the card keeps the slider's base value (not the animated value at the playhead). In other graphs the keyframes stay and keep animating the card.

**Exposed name** is the slider's label in the Effects tab, 1 to 80 characters. It starts as the card's own label, or Value 1, Value 2 and so on. Press Enter or click elsewhere to keep a new name.

Works for Value cards (Float and Integer) in every graph except audio graphs. A Value card that already belongs to a setting of the effect has no **Effects tab** box.

## Look up nodes in the catalog

The catalog lists the nodes, node groups and effects you can use, each with what it does, its inputs and outputs and its settings. Open it with **Catalog** at the top of the Nodes panel; it opens in the inspector beside the graph. Click **Catalog** again to close it.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Nodes panel with the node catalog open in the inspector, searched for blur.](./assets/nodes/node-catalog.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 796" aria-hidden="true" focusable="false">
<defs><marker id="node-catalog-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M159 138 L243 138" marker-end="url(#node-catalog-arrow)" />
<circle class="docs-shot-number" cx="159" cy="138" r="18" /><text x="159" y="138" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M587 181 L671 181" marker-end="url(#node-catalog-arrow)" />
<circle class="docs-shot-number" cx="587" cy="181" r="18" /><text x="587" y="181" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M587 232 L671 232" marker-end="url(#node-catalog-arrow)" />
<circle class="docs-shot-number" cx="587" cy="232" r="18" /><text x="587" y="232" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M587 283 L671 283" marker-end="url(#node-catalog-arrow)" />
<circle class="docs-shot-number" cx="587" cy="283" r="18" /><text x="587" y="283" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Catalog: opens the catalog in the inspector. 2 — Search field: all words must match. 3 — Graph menu: only what fits one kind of graph. 4 — Technical details: how each node runs.</figcaption>
</figure>

The search field finds names, descriptions, categories, other words for the same thing and signal types, such as "mask" or "number". With several words, an entry must match all of them. The count below shows how many entries are left.

The graph menu shows only what fits one kind of graph: Image, 3D, Curves, Splat, Audio, Flock or Clip effects. **All graphs** shows everything.

**Technical details** adds each node's family, how it runs, what state it keeps and what uses it. Your choice is kept for next time.

Each entry opens to show its description, the graphs it works in, its inputs and outputs, and each setting with its default, range and whether it takes keyframes. The catalog only shows; to add a node, use the right-click menu.

## Limits

- Effect presets live in this browser, for all your projects. They are not in the cloud and not in the project file. Effects you added from them are saved with the project as usual.
- You cannot publish your own node groups to a shared library yet.
- Node groups work in picture effects, not inside audio, Flock or scene graphs.

## Technical details

[The bundled node groups](./Node-Groups.md) · [Node Catalog](./Node-Catalog.md) · [Effect system](./Effect-System.md)
