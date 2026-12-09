[Back to Nodes](./Node-Workspace.md)

# Nodes for 3D scenes

3D clips have nodes too: for the surface of a picture in space, for the blocks of Voxel Relief and for the points of a Gaussian splat. The basics of 3D are in [3D layers](./3D-Layers.md).

<figure class="docs-shot">

![Voxel Relief on a photo: the picture is built from blocks of different height.](./assets/effects/voxel-relief.webp)

<figcaption>Voxel Relief: brightness becomes height.</figcaption>
</figure>

## A picture in space

A 3D video or image clip has a gold **3D Scene** group:

<figure class="docs-shot">

![Frame, Image texture, Material, Mesh, Transform and 3D render in a row; Geometry joins at Mesh.](./assets/nodes/scene-flow.svg)

<figcaption>The frame becomes a material, the material goes on a shape, the shape is placed in space and rendered.</figcaption>
</figure>

- **No texture cable:** the surface shows its plain colour.
- **No geometry or material:** there is no object.
- **No Transform in the chain:** the object ignores the position of the clip. The keyframes stay.
- **Primitive geometry:** swap the plane for a Box, Sphere or Cylinder. These take a colour and opacity, not a picture.

**Byp** works on these nodes as well. On Transform and UV it skips the step. On Frame and Image texture it leaves the plain colour. On Geometry, Material, Mesh and 3D render it hides the object.

## Voxel Relief

[Voxel Relief](./effects/voxel-relief.md) opens into the steps that turn brightness into height: luminance, clamp, power, multiply, add, then the grid and the blocks.

**Remix:** open the group, select the primitive and change **Shape** from Box to Sphere or Cylinder.

## Gaussian splats

[Splat Exploration](./effects/splat-exploration.md) adds branches for points, particles and a wireframe mesh. Forces and mesh materials are nodes of their own. Open the **Particles** group to change how they move. Ready-made parts are under **Node Groups**: Particle System, Splat Cleanup, Splat Rays and Mesh Overlay.

**Byp** on a branch switches it off and saves its computing time.

### Put one branch on its own track

1. In the Splat Exploration graph, select a Gaussian Surface, a Mesh Object or a group that contains one.
2. Choose **Show output in timeline** in the toolbar or the right-click menu.

You get a new track with a linked clip. Both clips share the same nodes, and nothing is drawn twice.

| You do… | What happens |
|---|---|
| change opacity, visibility or transform of the output | only that output changes |
| move the original clip | the outputs move along |
| trim an output | it shows for a shorter time, the animation does not restart |
| hide the original | the outputs stay visible |
| delete an output | its branch returns to the original |
| delete the original | the graph stays for the other outputs |

In the timeline, `[graph]` marks the original and `[out]` an output. The bar above the graph switches between them.

## Effects on 3D clips

With one 3D object in the scene, with any number of lights, effects after **3D render** work on the rendered picture. With Face Cables, effects before it change the texture and effects after it change the scene.

Several 3D objects share one picture. To put an effect on all of them, use a nested composition.

## Limits

- One clip draws one connected mesh, not a whole scene of objects.
- Models, splats, Voxel Relief and Flock use their own renderers.
- Only splat branches can become their own track. They cannot run at their own speed, live in another composition or become an independent copy.

## Technical details

[3D scene graph and execution](./Node-Scene-Internals.md#3d-scene-graph) · [Splat Exploration nodes](./Gaussian-Splat-Internals.md#splat-exploration-nodes)
