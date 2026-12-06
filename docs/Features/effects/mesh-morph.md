# 3D Morph

<!-- effect-docs: basic page sha=bb44fc3e5a47, written by scripts/effect-docs.mjs. Delete this line to write the page by hand (template B in Documentation-Site.md). -->

Morphs the mesh of a 3D clip (primitive, 3D text or model): blob, spikes, ripples, twist, target shapes and shattering pieces, with colour and glow on the peaks. Made for MIDI and Live Notes.

Group: [3D & Particles](../Effects-3D-Particles.md) · [How to add an effect](../Effects.md#add-an-effect)

*A short page made from the editor’s effect catalog: what the effect does and its controls. Tips and its node setup will follow.*

**Presets:** Liquid · Spike Ball · Sound Rings · Wire Pulse · Shattered. Pick one in the **Preset** row of the effect card.

## Controls

<!-- generated:controls start -->
| Control | Range | Default |
|---|---|---|
| **General** | | |
| Amount | 0 to 100% | 100% |
| **Shape** | | |
| Target Shape | Sphere, Cube, Diamond, Star | Sphere |
| Morph to Target | 0 to 100% | 0% |
| Punch | 0 to 100% | 0% |
| Stretch | −80 to 200% | 0% |
| Twist | −360 to 360° | 0° |
| **Surface** | | |
| Blob | 0 to 100% | 25% |
| Blob Detail | 0.3 to 6 | 1.5 |
| Spikes | 0 to 100% | 0% |
| Spike Density | 1 to 8 | 3 |
| Ripple | 0 to 100% | 0% |
| Ripple Count | 0.5 to 20 | 4 |
| Ripple Phase | 0 to 360° | 0° |
| **Break** | | |
| Shatter | 0 to 100% | 0% |
| Pieces | 4 to 200 | 40 |
| **Look** | | |
| Color | 0 to 100% | 0% |
| Base Color | a colour | `#20264f` |
| Peak Color | a colour | `#ff6a3d` |
| Glow | 0 to 400% | 0% |
| Edge Light | 0 to 200% | 0% |
| Wire | 0 to 100% | 0% |
| Facets | 0 to 100% | 0% |
| **Motion** | | |
| Blob Speed | −3 to 3 | 0.3 |
| Ripple Speed | −4 to 4 | 0.5 |
| Spin | −360 to 360°/s | 0°/s |
| **Quality** | | |
| Mesh Detail | 1 to 5 | 3 |
<!-- generated:controls end -->

## Technical details

It changes over time: its picture depends on the playback time or on earlier frames. How effects are stored, rendered and exported: [Effect system](../Effect-System.md). Its building blocks: [Node Catalog](../Node-Catalog.md).
