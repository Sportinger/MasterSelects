# 3D layers

Put your clips into space: a video becomes a picture on a plane, next to models, 3D text, lights and Gaussian splats. A camera clip films the scene, and you fly it with the mouse like in a game. Everything stays on the timeline, so you cut and keyframe 3D like any other clip.

<figure class="docs-shot">

![The 3D layout: three edit views from the front, side and top, the camera's picture at the bottom right with two pictures on planes, 3D text and a ring, and the Properties panel with the 2D/3D switch](./assets/3d/3d-layout.webp)

<figcaption>① The 3D layout in the workspace bar. ② The camera's picture: what your film shows. ③ An edit view: here you move things without changing the shot. ④ The 2D/3D switch of the selected clip.</figcaption>
</figure>

## Try it

1. Click **3D** at the bottom of the window. The 3D layout opens and the timeline gets a camera clip, if it has none yet.
2. Select a video clip and switch **2D | 3D** in **Properties → Transform** to 3D. The video is now a plane in the scene.
3. Right-click empty space on a video track and choose **Add Layer → 3D → Cube**.
4. Drag in the preview: the left button turns around the scene, **Shift** + left moves it, the right button looks around. **W A S D Q E** fly.
5. Press **Ctrl+Z** to take a step back.

## What can be in a scene

| Thing | How you get it |
|---|---|
| a video, picture or composition on a plane | switch the clip to **3D** in **Properties → Transform** |
| a model | import an `.obj`, `.fbx`, `.gltf` or `.glb` file |
| a cube, sphere, plane, cylinder, torus or cone | **Add Layer → 3D** |
| 3D text | **Add Layer → 3D → 3D Text** |
| a camera | **Add Layer → 3D → Camera** |
| a light | **Add Layer → 3D → Light** |
| a Gaussian splat (a 3D scan) | import a `.ply`, `.splat`, `.spz`, `.sog` or another splat file |
| a force that pushes splats around | **Add Layer → 3D → 3D Effector** |

## Ideas

| Idea | How |
|---|---|
| **A video wall in space** | several clips in 3D, each turned a little: [Pictures, models and text in 3D](./3D-Objects.md) |
| **A flight through a scan** | a splat, a camera and keyframes on its position: [Gaussian splats](./Gaussian-Splats.md) · [Camera and lights](./3D-Camera-Lights.md) |
| **A title that turns** | 3D text with rotation keyframes |
| **A shaking hand-held camera** | **Camera Shake** on the camera clip |
| **Light like in a photo studio** | a panel light and a point light: [Camera and lights](./3D-Camera-Lights.md) |
| **A scan that falls apart** | the **Splat Exploration** effect: [Splat Exploration](./effects/splat-exploration.md) |

## Find your way

| I want to… | Page |
|---|---|
| put clips, models and text into 3D | [Pictures, models and text in 3D](./3D-Objects.md) |
| move the camera, light the scene, render it nicer | [Camera and lights](./3D-Camera-Lights.md) |
| use a 3D scan | [Gaussian splats](./Gaussian-Splats.md) |
| build 3D with nodes | [Nodes for 3D scenes](./Node-3D-Scenes.md) |
| render with real light | [Path Tracing](./Path-Tracing.md) |
| make a scan from a video | [Browser 3D Scan](./3D-Scan.md) |

**For developers:** [3D internals](./3D-Internals.md) · [Gaussian splats: inside](./Gaussian-Splat-Internals.md) · [How tracking and 3D nodes work inside](./Node-Scene-Internals.md)
