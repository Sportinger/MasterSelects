# Projector

<!-- effect-docs: basic page sha=fe73aef6f757, written by scripts/effect-docs.mjs. Delete this line to write the page by hand (template B in Documentation-Site.md). -->

Turns the clip into a projector: its picture lights every 3D model that carries baked light paths, with coloured glass, reflections and bounced light.

Group: [3D & Particles](../Effects-3D-Particles.md) · [How to add an effect](../Effects.md#add-an-effect)

*A short page made from the editor’s effect catalog: what the effect does and its controls. Tips and its node setup will follow.*

## Controls

<!-- generated:controls start -->
| Control | Range | Default |
|---|---|---|
| **Projector** | | |
| Brightness | 0 to 60000 lm | 12000 lm |
| Gauze | 0 to 100% | 15% |
| Room light | 0 to 200% | 0% |
| **Picture** | | |
| Fit | Fill, Fit inside, Stretch | Fill |
| Size | 10 to 400% | 100% |
| Move X | −100 to 100% | 0% |
| Move Y | −100 to 100% | 0% |
| **Camera** | | |
| Exposure | −10 to 6 EV | −2.2 EV |
| Contrast | 0.6 to 2 | 1.3 |
<!-- generated:controls end -->

## Technical details

How effects are stored, rendered and exported: [Effect system](../Effect-System.md). Its building blocks: [Node Catalog](../Node-Catalog.md).
