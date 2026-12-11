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

A **Value** card holds one number. In the inspector, **Type** switches between Float and Integer (cuts off the decimals). You can set its own Min, Max and Default; right-click the number to go back to the default.

**Split Vector** and **Combine Vector** take a colour or a position apart and put it together again. Choose the number of components in the inspector; often the right one is picked when you plug in a cable.

## Save your own effects

1. Select an effect card and open **Effect presets** at the top.
2. Type a name and choose **Save effect copy**.
3. On another clip, choose **Add copy**.

A preset keeps the settings, the nodes inside and their layout. It does not keep keyframes or media files. Copies are independent of each other.

## Limits

- Effect presets live in this browser, for all your projects. They are not in the cloud and not in the project file. Effects you added from them are saved with the project as usual.
- You cannot publish your own node groups to a shared library yet.
- Node groups work in picture effects, not inside audio, Flock or scene graphs.

## Technical details

[The bundled node groups](./Node-Groups.md) · [Node Catalog](./Node-Catalog.md) · [Effect system](./Effect-System.md)
