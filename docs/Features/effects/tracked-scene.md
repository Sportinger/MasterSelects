# Tracked Scene

<!-- effect-docs: basic page sha=46938ed50956, written by scripts/effect-docs.mjs. Delete this line to write the page by hand (template B in Documentation-Site.md). -->

Draws tracked face landmarks as dots connected by lines in the Overlay color, like a motion-capture mesh.

Group: [Tracking & Overlays](../Effects-Tracking.md) · [How to add an effect](../Effects.md#add-an-effect)

*A short page made from the editor’s effect catalog: what the effect does and its controls. Tips will follow.*

## Controls

<!-- generated:controls start -->
| Control | Range | Default |
|---|---|---|
| **Mix** | | |
| Amount | 0 to 1 | 0.8 |
| **Color** | | |
| Overlay | a colour | `#36f59a` |
<!-- generated:controls end -->

**Styles:** the **Style** menu in the effect card switches to another look of the same engine. Controls you changed keep their values and keyframes when the new look has the same control, also under another name; the others start at the new look's defaults. Looks of Tracking & Overlays: [CCTV](./cctv.md), [HUD Tracker](./hud-tracker.md), [Rain Reveal](./rain-reveal.md), [Stardust](./stardust.md).

## Technical details

Tracked Scene is one look of the tracking overlay engine; its looks share one renderer. It keeps moving while the playhead stands still. It has no node setup to open. How effects are stored, rendered and exported: [Effect system](../Effect-System.md).

Go deeper: [Effect system: landmark tracking effects](../Effect-System.md#landmark-tracking-effects)
