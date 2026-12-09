[Back to 3D layers](./3D-Layers.md)

# Gaussian splats

A Gaussian splat is a 3D scan made of millions of soft coloured dots. It looks like a photo from every side. In MasterSelects a splat is a clip like any other: it sits in the same scene as your planes, models and camera.

<figure class="docs-shot">

![Left, a Gaussian splat of a colourful ball with a ring over green ground in the camera's picture; right, its Gaussian tab with Renderer, Splat Scale, Orientation, Max Splats and Sort Every](./assets/3d/gaussian-splat.webp)

<figcaption>① The splat in the scene. ② The Gaussian tab. ③ Splat Scale makes the dots smaller or bigger. ④ Orientation: turn the splat over if it shows upside down.</figcaption>
</figure>

## Try it

1. Import a splat file: `.ply`, `.compressed.ply`, `.splat`, `.ksplat`, `.spz`, `.sog`, `.lcc` or a zipped SOG `.zip`.
2. Drag it onto the timeline. It becomes a 3D clip; a large scan shows its loading progress in the preview.
3. Fly the camera through it: [Camera and lights](./3D-Camera-Lights.md#fly-the-camera).

## The Gaussian tab

| Setting | What it does |
|---|---|
| **Splat Scale** | makes every dot larger or smaller; the dots stay in place |
| **Max Splats** | how many dots are drawn at most; 0 draws all |
| **Sort Every** | how often the dots are sorted by depth while you move; 0 stops it |
| **Orientation** | turns the scan the right way up if it arrives upside down |
| **Near Plane** and **Far Plane** | cut away what is too close or too far from the camera; the Front, Side and Top edit views ignore them |

Fewer dots and less sorting make a large scan run faster. Every preview sorts the dots for
its own camera, so the edit views and the camera view each show the scan in the right order.

## Push splats around

**Add Layer → 3D → 3D Effector** adds an invisible force. It works where it is, with its scale as its size.

| Mode | The dots |
|---|---|
| **Repel** | flee from it |
| **Attract** | are drawn in |
| **Swirl** | turn around it |
| **Noise** | tremble |

**Strength**, **Falloff**, **Speed** and **Seed** sit in the **Effector** tab. Models, shapes and 3D text move along as a whole; 3D planes are left alone.

## Let a scan come apart

The **[Splat Exploration](./effects/splat-exploration.md)** effect turns a scan into rays, particles or a wire mesh, lets a street run through a window or roll around a ring, and dissolves dots and puts them back. It is built from nodes you can change: [Nodes for 3D scenes](./Node-3D-Scenes.md).

## Very large scans

A scan with tens of millions of dots can be packed into a `.lod.zip` with levels of detail. The editor shows it after a moment and loads the fine detail near the camera while you fly. How to build one: [Streamed LOD packages](./Gaussian-Splat-Internals.md#gaussian-splats).

## Technical details

[Gaussian Splats](./Gaussian-Splat-Internals.md#gaussian-splats) · [Splat Effectors](./Gaussian-Splat-Internals.md#splat-effectors) · [Splat Exploration nodes](./Gaussian-Splat-Internals.md#splat-exploration-nodes)
