[Back to Nodes](./Node-Workspace.md)

# The node canvas

How to move around a graph, choose which clip it shows, group cards and lay cables. New here? Start with [Build your first node graph](./guides/first-node-graph.md).

<figure class="docs-shot">

![The top of the Nodes tab with numbered callouts on its controls.](./assets/nodes/canvas-toolbar.webp)

<figcaption>1 — Source: which graph you see, with its lock on the left. 2 — + Control: add a control node. 3 — Lines: how cables run. 4 — Fit: show everything.</figcaption>
</figure>

## Choose what you see

**Source** is the list at the top left.

| Choice | Shows |
|---|---|
| **Timeline** (default) | the whole composition, see [The timeline as a graph](./Node-Timeline-View.md) |
| **Active** | the clip you clicked last; with nothing selected, the composition |
| a clip | always that clip, whatever you select |

**Lock** switches between keeping the shown graph and following the selection. You can open several Nodes tabs with different clips; the layout remembers them. If a chosen clip is missing, the tab says so. Clips of another composition come back when you open that composition.

A linked video and audio clip share one graph. Click either of them.

## Move around

| I want to… | Mouse | Touch |
|---|---|---|
| move the view | drag the empty canvas | drag with one finger |
| zoom (5–240 %) | scroll | pinch with two fingers |
| select several cards | drag with the right button | – |
| add a node | right-click | **Add** in the toolbar |
| delete | Delete key | **Delete** in the toolbar |

- **Fit** shows the whole graph. **Focus** on a group shows only that group.
- The source and the target of a clip cannot be deleted.
- Below 75 % zoom the card titles are drawn larger, so you can still read them.

## The inspector

The narrow handle at the right edge shows or hides the inspector, which holds the settings of the selected card. It starts open and stays the way you left it. While it is hidden, **Catalog**, **Effect presets**, the **Animation** area of a card and **Edit transform curves** open it too. Each Nodes tab remembers its own state. On a phone the inspector is a drawer that starts closed.

Drag a number to change it. Hold Shift for ten times faster, Ctrl for ten times finer.

## Groups

Effects, Color, Flock, Face Cables and 3D scenes are groups. A closed group looks like a normal card.

- Click **›** beside the title to open it, and the arrow in its header to close it. **Expand all** and **Collapse all** do it for every group.
- Drag the header to move a group with everything in it.
- **Byp** switches the group off without changing anything inside.
- Select cards and press **Ctrl+G** to make your own group. Groups can hold groups. Rename or ungroup them in the inspector.

Opening and closing only changes what you see, never the picture.

**Move a card into another group:** click the **lock** in the header of the group it is in, then drag the card into an open group. Between effects of the same kind the node really moves, with its values and keyframes. Cables that have no free partner there stay unplugged.

If a node is missing a connection, its effect pauses and the group header shows a warning. Hover it to read what is missing. Once the cable is back, the effect goes on.

## Cables

- **Connect:** drag from a socket to a matching socket. It snaps when it fits.
- **Move or unplug:** drag the small grip at the end of a cable to another socket, or drop it on the empty canvas. Escape cancels.
- **Add and connect in one go:** drag from a socket with the right button, drop on the empty canvas and pick a node. The list holds only nodes that fit.
- **What is this socket?** Hover it, or tap it. Colours stand for the kind of signal: picture, depth, shape, number and so on.

A cable you cannot unplug says why. Cables between Source, Transform, Masks, Color and Target are fixed. Pulling the cable out of an effect takes that effect out of the chain and leaves it beside it, unused.

### Change the order of effects

Connect the output of effect A to the input of effect B: A now runs directly before B. Or use **Move effect earlier** and **Move effect later** in the inspector. The Effects tab in Properties shows the same order.

### Branch points

Double-click a cable to put a point on it. Drag the grip beside the point to another input, and the cable forks there. Drag a point to move it, double-click it to remove it. Points only tidy the picture of the graph.

## Keep it tidy

| Button | What it does |
|---|---|
| **Arrange** | sorts all cards again, keeps your view |
| **Reset** | sorts the cards, forgets your own positions and fits the view |
| **Compact** | wraps long chains into rows |
| **Lines** | Curved, Angular or Smart (right angles with round corners) |
| **Avoid** | leads cables around cards instead of behind them |

Lines and Avoid are your own preference. Compact is saved with the graph.

## With the keyboard

Tab moves between cards and sockets. On a socket, Enter shows its details and Shift+F10 opens the list of matching nodes. On the plug of a cable, Delete removes the cable and Enter selects it. With several branch points selected (Shift-click), they move together.

## Technical details

[How the node canvas draws](./Node-Canvas-Rendering.md) · [How the Node Workspace works inside](./Node-Workspace-Internals.md)
