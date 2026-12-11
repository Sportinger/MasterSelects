[Back to 3D layers](./3D-Layers.md)

# Camera and lights

A camera clip decides what the 3D scene shows; light clips decide how bright it is. Both are clips on the timeline: where they lie, they are active, and their values take keyframes.

<figure class="docs-shot">

![Left, an edit view from the side with the camera as a cyan frustum and a light as an L dot with its range circle; right, the camera's Properties with Navigation and Lens](./assets/3d/camera-lights.webp)

<figcaption>① The camera in an edit view. ② A light and its range. ③ Navigation: Orbit or FPS, touch controls and the flying speed. ④ Lens: Field of View and Focal Length.</figcaption>
</figure>

## The camera

Add one with **Add Layer → 3D → Camera**, or click **3D** at the bottom of the window: the 3D layout adds a camera on its own. On the timeline it carries a small **3D** camera badge.

In **Properties → Transform** the camera has:

| Section | What it does |
|---|---|
| **Lens**: **Field of View** and **Focal Length** | how wide it sees; a short focal length is wide, a long one is close |
| **Clipping Planes**: **Near** and **Far** | the nearest and farthest distance it draws |
| **Position X / Y / Z** | where it stands |

The shape of the camera picture is set in the expanded camera track on the timeline: **Res X** and **Res Y**.

## Fly the camera

Click into the 3D picture of a preview that is not in **Edit** mode. That selects the camera at the playhead, and the same press already moves it:

| To | Do |
|---|---|
| turn around the scene | drag with the left button |
| move sideways and up | **Shift** + left drag, or the middle button |
| look around | drag with the right button |
| fly | **W A S D**, **Q** down, **E** up |
| go forward or back | the mouse wheel |

- Without keyframes the camera simply takes the new place. With position or rotation keyframes, flying sets a keyframe at the playhead, so you can record a flight while it plays.
- A whole flight is one step for **Ctrl+Z**.
- Lock the camera track to keep clicks and keys in the preview from moving the camera.
- **Properties → Transform → Navigation** holds the settings for flying: **Move Speed** sets how fast **W A S D Q E** move. On a touch screen, choose **FPS** and turn **Touch Overlay** on: the preview then shows a pad to move, buttons for up and down, and an area to look around.
- **Continuous / Orbit** on a rotation keyframe makes the camera circle instead of taking the short way. See [Rotation path](./Keyframes-Curves.md#rotation-path).

## Look from outside

Switch the preview to **Edit** (the button shows while the overlay button is on; **Tab** also switches). You now look through your own editor camera and see the real camera as a small frame with its viewing direction.

| Key | View |
|---|---|
| **1** | front |
| **2** | side |
| **3** | top |
| **4** | back to the free editor view |

What you do here does not move the real camera. Select the camera clip to get its handles. More about Edit mode: [Edit in the preview](./Preview-Edit.md).

## Camera Shake and Physical Camera

- **Camera Shake** in the camera's Transform tab adds a hand-held wobble: **Strength** in degrees, **Frequency**, **Seed**. Strength 0 switches it off. Keyframe the strength for a short jolt.
- **Physical Camera** adds **Exposure**, **Tone Mapping**, **f-Stop** and **Focus Distance** for depth of field, and **Shutter** for motion blur in the export. More in [Path Tracing](./Path-Tracing.md).

## Lights

Add one with **Add Layer → 3D → Light**. A light is not drawn itself; it lights shapes, 3D text and models.

| Type | Light |
|---|---|
| **Point** | from one point in all directions, like a bulb |
| **Panel** | from a surface in one direction, like a softbox |
| **Environment** | from all around; give it a picture under **Env Map** and the light comes from its bright side |

The **Light** tab holds type, colour, intensity, diameter and shadows. Intensity, diameter, colour and shadow strength take keyframes. Move and turn the light in **Transform**.

Shadows in the normal view fall only from and onto strands and face cables; shapes and models do not shadow each other there. **Path Traced** shadows everything.

## Raster or Path Traced

The button in the preview toolbar switches the 3D scene between **Raster** (fast, for working) and **Path Traced** (real light, reflections and soft shadows, slower). See [Path Tracing](./Path-Tracing.md).

## Technical details

[Scene Camera](./3D-Internals.md#scene-camera) · [Scene Lights](./3D-Internals.md#scene-lights) · [Render Engine](./3D-Internals.md#render-engine) · [Additive camera shake](./3D-Internals.md#additive-camera-shake)
