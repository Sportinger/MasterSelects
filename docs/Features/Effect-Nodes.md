[Back to Using effects](./Effects.md)

# How effects are built

Most effects are small node setups: a few cards that take the clip's picture, work on it step by step and hand it on. You can open that setup, see how the look is made, and change it, for this one effect on this one clip.

## Try it

1. Add **Gaussian Blur** to a clip and open the **Nodes** tab. In the **Source** list at the top left, pick the clip.
2. The blur is one folded card. Click the **›** left of its title: the card opens into the blur's own nodes.
3. Click the **Radius** card, the blur's value. Drag its value in the inspector: the Radius in **Properties → Effects** moves with it, because both are the same value.
4. The blur works in two steps, **Horizontal Pass** and **Vertical Pass**; click the **›** of a folder, or double-click it, to see its cards. Press **Byp** in the blur's header to compare with and without, then press it again.
5. Press **Ctrl+Z** to undo anything you tried.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The Nodes tab with the Gaussian Blur of a picture clip opened as a group: Input Frame and the selected Radius card on the left, the folded folders Constants, Coordinates & Resources, Radius & Tap Count, Premultiplied Source, Horizontal Pass, Vertical Pass and Straight Alpha Output in the middle, Output on the right, and Byp in the group header](assets/effects/effect-nodes-gaussian-blur.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 535" aria-hidden="true" focusable="false">
<defs><marker id="effect-nodes-gaussian-blur-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 23 L106 23" marker-end="url(#effect-nodes-gaussian-blur-arrow)" />
<circle class="docs-shot-number" cx="22" cy="23" r="18" /><text x="22" y="23" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M27 495 L111 495" marker-end="url(#effect-nodes-gaussian-blur-arrow)" />
<circle class="docs-shot-number" cx="27" cy="495" r="18" /><text x="27" y="495" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M311 417 L311 377" marker-end="url(#effect-nodes-gaussian-blur-arrow)" />
<circle class="docs-shot-number" cx="311" cy="417" r="18" /><text x="311" y="417" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M460 23 L544 23" marker-end="url(#effect-nodes-gaussian-blur-arrow)" />
<circle class="docs-shot-number" cx="460" cy="23" r="18" /><text x="460" y="23" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — The arrow opens and folds the effect. 2 — Radius, the same value as in Properties. 3 — Horizontal Pass, one step of the blur. 4 — Byp switches the whole effect off.</figcaption>
</figure>

## Open an effect

The way in is the **Nodes** tab: pick the clip as **Source** and click the **›** beside an effect's title, as in [The node setup](./Effects.md#the-node-setup). Opening, closing and moving groups: [The node canvas](./Node-Canvas.md#groups).

A few effects have a direct way in from Properties: **Open Nodes** in Flocking, Voxel Relief and Splat Exploration and in the **Sample graph** row of Audio Math, **Open clip nodes** in Face Cables, and **Nodes** in the **Color** card. A value that a node drives shows **Go to source** under its row, which leads to that node.

Some effects have no node setup, for example Transform, Lens Correction, Guided Perspective, Motion Trails and Stick Figure. They show as a plain card without **›**; change them in Properties.

## Read the setup

Most picture effects run from left to right like this:

- **Input Frame** is the clip's picture as it arrives, after the effects above.
- The work happens in folders, one per step. Their names say what the step does, for example **Horizontal Pass** and **Vertical Pass** in a blur. Folders start closed; their **›** opens them.
- The values of the effect are cards named like their rows in Properties; when there are several, they sit in a **Parameters** folder. **Constants** holds fixed numbers of the recipe. **Coordinates & Resources** holds what the effect reads besides the picture: position in the frame, size, time, a letter sheet or earlier frames.
- **Output** is the finished picture, handed on to the next effect.

Swarms, splats and Voxel Relief are built differently; their pages describe their nodes.

Every card shows the picture at that point, so you can follow the look step by step: [Node previews](./Node-Previews.md).

## Change it

Whatever you change inside stays with this one effect. The same effect on other clips, and the effect added fresh from the list, start from the original setup. A copied clip takes your changed setup along.

**Values.** A card in **Parameters** is the Properties value itself: it takes keyframes there and here alike. A card in **Constants** belongs to the recipe; changing it changes the look for this effect only.

**Add a node.** Right-click a cable inside the effect to put a node into it, or use **Add node…** in the inspector of a selected node. How adding works: [Adding nodes](./Node-Adding.md).

**Switch off one node.** Cards that can be skipped have a bypass button: the picture then goes past them. Not every card can be skipped; a folder with a way around it has its own **Byp**.

**Remove a node.** Select it and press **Delete**; a closed folder goes as a whole. Input Frame, Output and the cards the effect cannot work without stay: the editor says "This group requires that node."

**Show a value in Properties.** Select a free value card and tick **Effects tab** in the inspector. Give it an **Exposed name**; it appears in the clip's Properties under the name of its group, or under **Graph values**, and takes keyframes like any other value.

Each change is one undo step with its own name in the history, for example "Connect nodes" or "Edit node parameter".

**Remix:** in the Gaussian Blur, make the blur stretch sideways: open **Vertical Pass**, multiply its Sigma by a **Value** of 0.3 and plug the result into both **Gaussian Falloff** nodes there. Step by step: [Gaussian Blur](./effects/gaussian-blur.md).

## Back to the original

There is no reset button. These ways lead back:

- **Undo** steps back through your changes.
- A new **Style**, or **Update node setup** from a preset, starts from the untouched setup again: [Styles and presets](./Effects.md#styles-and-presets).
- Remove the effect and add it again.

## Keep your version

Save a changed effect as your own and add it to other clips: [Save your own effects](./Node-Adding.md#save-your-own-effects). Presets in the Properties card are something else: named values for the untouched setup, see [Styles and presets](./Effects.md#styles-and-presets).

## When something is missing

- A card that lacks a cable pauses the effect, as described in [Groups](./Node-Canvas.md#groups). Its switch in Properties stays on meanwhile.
- A cable that would make a loop is refused.
- An effect that the graphics card cannot build is skipped, and its Properties card says so. Other effects keep running.
- A saved effect that cannot be read is switched off and shows as **Invalid saved graph**; the rest of the project stays as it was.

## Limits

- No limit on nodes or cables per effect.
- One picture effect can hold up to 64 values and read up to 8 pictures in one step; node groups nest inside each other up to 4 levels. Going over pauses the effect with a message.
- A 33rd folder in one effect is refused.
- A setup too large to build as one program pauses the effect and says so.

## Technical details

- How effects are registered and run: [Effect system](./Effect-System.md). The stage folders of each effect: [The bundled node groups](./Node-Groups.md).
- **For developers:** [Node workspace internals](./Node-Workspace-Internals.md)
