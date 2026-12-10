# Yarn, fibres and light

The last nodes of a [Weave](./Weave.md) graph decide what the threads look like: how thick they are, how many plies and fibres they twist from, which hairs stray off, what material they are made of, and how they are drawn into the 3D scene.

<!-- picture pending: kind=doc-clip-loop; shows=a slowly turning trefoil knot of thick yarn in close-up, three plies twisted from fibres, stray loops and free ends, lit from the upper left with a soft shadow inside the knot; callouts=none; state=Knot (Trefoil) → Yarn Profile (Radius 0.05) → Flyaways (Density 8) → Fiber Material (Wool, Color #c8a070) → Strand Render (Analytic) on a black Blank Clip, camera close; caption=One knot, three plies of fibres with flyaways, Wool, Analytic. -->

The usual chain ends: … → **Yarn Profile** → **Flyaways** → **Fiber Material** → **Strand Render** → **Scene Output**. Only Strand Render is needed: without the others the curves are drawn as single thin strands.

**Tip:** for a close-up, choose **Analytic** under Strand Render's **Antialiasing**: every fibre stays clean and nothing flickers.

## Yarn Profile

Turns each curve into a twisted yarn of plies, and each ply into fibres. The twist follows the length of the curve, so a yarn that grows thicker never spins.

**Plies** – how many strands twist into one yarn. 1 is a single strand, 3 a classic yarn. 1 to 8, default 3.

**Fibers per Ply** – how many fibres twist into each ply. Plies × fibres can be at most 256. 1 to 32, default 7.

**Radius** – how thick the yarn is, in scene units. 0.005 is fine thread, 0.03 a knitting yarn in a medium shot. 0 to 10, default 0.03.

**Ply Twist** – how often the plies wind round each other per unit of length. Negative turns the other way. −500 to 500, default 5.

**Fiber Twist** – how often the fibres wind round their ply. Real yarn twists fibres against the plies, so it is negative by default. −2,000 to 2,000, default −11.

**Surface Feed** – lets the plies, fibres and stray hairs slide along the yarn, in units per second, while the yarn itself stays in place: yarn that seems to feed through a knitting zone. It does not move colours or simulate tension. −10 to 10, default 0.

The **Radius Scale** input changes the thickness per point: 0 makes the yarn vanish there, values above 1 swell it. The Weave effect grows and hides its net this way.

## Flyaways

Single fibres that leave the yarn at random places: loops that arc off and return, and free ends that stick out. They need a Yarn Profile before them.

**Density** – how many flyaways per unit of yarn length. 0 to 200, default 3.

**Length** – how long one is along the yarn. 0.001 to 10, default 0.08.

**Lift** – how far it rises off the yarn, in yarn radii. 0 to 50, default 2.5.

**Free Ends** – the share that stops at its peak as a loose end instead of returning as a loop. 0 to 1, default 0.35.

**Seed** – picks another random pattern. 0 to 9,999, default 0.

Flyaways follow the yarn's thickness, so a growing yarn grows them too. They do not collide with anything.

## Fiber Material

The material of the fibres, for the normal preview and for the path tracer alike. Choosing a **Preset** fills in all values, except those you exposed or keyframed; changing one afterwards sets the preset to **Custom**.

**Preset** – **Wool**, **Cotton**, **Silk**, **Synthetic**, **Hair** or **Custom**. Silk and synthetic shine, wool and cotton are soft and matte, hair takes its colour from melanin. Default Wool.

**Color** – the colour of the fibres. Default a warm off-white (Wool).

**Absorption** – **From Color** uses Color; **Melanin** colours like natural hair, from **Melanin** and **Melanin Redness**. Default From Color.

**Melanin** – how dark the hair colour is: 0 is blond-white, around 1.3 brown, 8 black. 0 to 8, default 0.

**Melanin Redness** – how red the hair colour is. 0 to 1, default 0.

**Roughness Along** – how wide the highlight runs along the fibre. Low is a sharp shine like silk. 0.02 to 1, default 0.45.

**Roughness Across** – how soft the fibre looks across its width. 0.02 to 1, default 0.75.

**Cuticle Tilt** – shifts the two highlights along the fibre, in degrees, as the scales of real hair do. −10 to 10, default 3.

**IOR** – how strongly the fibre bends light; it changes the shine. 1.01 to 2.5, default 1.55.

**Coat Tint** – the colour of the surface shine. Default white.

**Matte** – the share of dull, chalky reflection. More matte means less shine. 0 to 1, default 0.35.

**Fuzz** – how rough the stray hairs look in the path tracer. 0 to 1, default 0.5.

Its inputs **Color Field**, **Roughness Scale** and **Melanin Field** change the look per point, for stripes or gradients. **Selection** limits the material to some curves, so several Fiber Materials can share one graph; where they overlap, the last one wins.

## Strand Render

Draws the curves into the shared 3D scene.

**Width** – how wide one fibre is drawn, in scene units. 0 draws nothing. 0 to 1, default 0.004.

**Color** – the colour when no Fiber Material comes before it. Default a light cream.

**Antialiasing** – how thin fibres are smoothed. **Hashed** is fast and draws a share of very thin fibres a little stronger, which can shimmer in motion. **4x Coverage** draws every fibre with four samples per pixel and needs more memory. **Analytic** computes exactly how much of each pixel every fibre covers: the cleanest and the slowest. All three look the same in preview and export. Default Hashed.

**Subdivision** – how many straight pieces each curve segment becomes in the path tracer. Raise it for smooth curves in close-ups. 1 to 16, default 2.

Its **Color** input takes a colour per point (red, green and blue from 0 to 1) instead of one colour. With **Curve Info** you can make gradients along the yarn or alternate colours per thread; the colour travels with the yarn and is shared by its plies, fibres and flyaways.

<!-- picture pending: kind=compare; shows=the same woven sheet with Antialiasing Hashed left and Analytic right, enlarged so single fibres are visible; callouts=none; state=Weave effect defaults, paused at 6 s, preview at 100 %, enlarged crop of the sheet's middle; caption=Left: Hashed. Right: Analytic. -->

## Light and shadow

The threads are lit like round tubes, with the two fine highlights real hair and yarn show. Light clips in the composition light them like any 3D object; without a light clip a fixed light from the upper left applies. An environment light with a picture lights them from the picture's bright side.

Fibres shadow each other, so the inside of a knot or a thick yarn falls dark. With a point or panel light that has shadows on, the threads also cast shadows onto lit 3D objects, and solid objects between the light and the threads shadow them. Video and image planes do not receive these shadows.

For soft light that passes through the yarn, switch the preview to **Path Traced**: every fibre is then traced as a real round strand. See [Path Tracing](./Path-Tracing.md).

## In the composition

- **Blend mode.** The threads use the clip's **Blend Mode** in the Transform section, also inside a 3D scene: Screen lightens what lies behind, Multiply darkens it. Over an empty, transparent area there is nothing to darken.
- **Opacity** applies once to the whole thread layer.
- **Effects after Weave**, such as Glow, work on the threads' own picture before it joins the scene. The halo of a Glow therefore stays visible over a transparent background, and other layers are not caught in it.
- **Depth of field.** The 3D camera's **f-Stop** and **Focus Distance** soften threads out of focus, also in the normal preview. See [Camera and lights](./3D-Camera-Lights.md).

## Limits

- Only one thread layer passes its shadow to other 3D objects. Light linking is not available.
- Blend modes inside the scene and effects after Weave on its own picture work in the normal (raster) preview, not in a path traced scene.
- A Yarn Profile holds at most 256 fibres (plies × fibres per ply).

## Technical details

Fibres are shaded with Kajiya-Kay and Marschner highlights; their self-shadow uses deep opacity maps. Costs and the inner workings of the three antialiasing modes: [Weave internals](./Weave-Internals.md#rendering). Material model: [Path Tracing](./Path-Tracing.md).
