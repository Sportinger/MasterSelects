[Back to 3D layers](./3D-Layers.md)

# Pictures, models and text in 3D

Everything you place in a 3D scene is a clip on the timeline: a video on a plane, a model, a cube, a line of 3D text. You move it with the handles in the preview or with the numbers in **Properties → Transform**, and every value can have keyframes.

<figure class="docs-shot">

![The timeline's right-click menu with Add Layer, then 3D, open: Cube, Sphere, Plane, Cylinder, Torus, Cone, 3D Text, Camera, Light and 3D Effector](./assets/3d/add-layer-3d.webp)

<figcaption>① Right-click an empty spot on a video track, then Add Layer. ② 3D. ③ Shapes such as the Torus. ④ 3D Text, Camera and Light are in the same list.</figcaption>
</figure>

## A clip on a plane

Select a video, image or composition clip and switch **2D | 3D** in **Properties → Transform**. The clip becomes a plane in the scene, with its own position, rotation and depth. Switch back to 2D and the 3D values are reset.

- From the Media panel you can drop a picture or video straight onto the preview. It lands on a new top track, at the playhead, as a 3D plane.
- A composition clip in 3D shows its whole rendered picture, with transparency. Several planes can show the same composition and cost one render.
- **Analog Signal Lab** on a 3D plane is drawn onto the plane itself, so its noise and lines stay on it when you look from the side.

## Models

Import an `.obj`, `.fbx`, `.gltf` or `.glb` file like any other media. A model is always 3D.

- It is centred and scaled to fit the view when it comes in.
- Its colours and textures come along: OBJ with its `.mtl` file, glTF and GLB with their textures.
- The **3D** tab in Properties changes colour, texture, shading (**Asset**, **Lit** or **Unlit**, default **Asset**) and the UV scale and offset.
- An FBX with several parts lets you show all of them or just one.
- A numbered sequence of GLB files plays as an animated model.

## Shapes and 3D text

Right-click empty space on a video track and choose **Add Layer → 3D**:

| Item | You get |
|---|---|
| **Cube**, **Sphere**, **Plane**, **Cylinder**, **Torus**, **Cone** | a simple shape to build with |
| **3D Text** | text with depth; font, bevel and spacing in the **3D Text** tab |

The **[3D Morph](./effects/mesh-morph.md)** effect bends, twists, inflates and shatters a shape, 3D text or a model, and can follow the music.

## Move, turn and scale in the preview

Click the object's round badge in the preview, or select its clip. Handles appear:

| To | Do |
|---|---|
| switch between move, turn and scale | **W**, **E**, **R** |
| move along one axis | drag the red, green or blue arrow |
| move freely | drag the white centre |
| turn | drag one of the three rings |
| reset one value | double-click its handle |
| hide the handles | the overlay button in the preview; right-click it for single parts, see [Overlays](./Preview-Overlays.md) |

## A projector in the scene

Right-click the header of a video track and choose **Use as Projector**. Everything on that track is projected onto models that bring their own baked light paths, as from a real projector through glass. This only works with such prepared models; other models keep their normal light.

## Properties for each kind of clip

| Clip | Tabs |
|---|---|
| video or picture in 3D | Transform, Color, Effects, Masks, Analysis, Tracking |
| model | Transform, 3D, Color, Effects, Masks, Analysis |
| 3D text | 3D Text, Transform, Color, Effects, Masks |
| camera | Transform |
| shape (Cube, Sphere, Plane, Cylinder, Torus, Cone) | Transform, Color, Effects, Masks, Analysis, Tracking |
| light | Transform, Color (stays empty), Light |
| Gaussian splat | Transform, Color, Gaussian, Effects, Masks, Analysis |
| 3D Effector | Transform, Effector, Effects, Masks, Analysis |

## Technical details

[Per-Layer 3D Toggle](./3D-Internals.md#per-layer-3d-toggle) · [Composition Planes and Source Regions](./3D-Internals.md#composition-planes-and-source-regions) · [Projector](./3D-Internals.md#projector) · [3D Model Import](./3D-Internals.md#3d-model-import) · [Primitive Meshes and 3D Text](./3D-Internals.md#primitive-meshes-and-3d-text) · [Preview Scene Gizmo](./3D-Internals.md#preview-scene-gizmo)
