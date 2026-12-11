[Back to The editor window](./UI-Panels.md)

# iPad and touch

The full editor works with your fingers: on an iPad, a touch-screen laptop or a large Android tablet. Pinch to zoom the timeline, hold a finger still for the right-click menu, drag clips and values directly. A phone opens the smaller [Phone editor](./Phone-Editor.md) instead.

**You need:** for the preview and the export, a browser with WebGPU. On an iPad that comes with iPadOS 26; on an older system the editor says so, and projects and the timeline still work.

## Try it

1. Open the editor on the iPad. Every iPad, including the iPad mini, gets the full editor.
2. On the timeline, spread two fingers apart: time zooms in around the point between them.
3. Drag a clip with one finger. Touch near its edge to trim it instead.
4. Hold a finger still on a clip for half a second: its right-click menu opens.
5. Pinch outward on a panel, for example Media: it fills the window. Pinch inward to bring the layout back.

<!-- picture pending: kind=doc-clip-operation; shows=an iPad in landscape with the full editor: two fingers pinch the timeline to zoom in, then one finger drags a clip and a long press opens its menu; callouts=; state=a project with three clips on video track 1, Video layout, iPad in landscape; caption=Pinch to zoom the timeline, drag a clip, hold for its menu. -->

## Which editor you get

Only phones open the [Phone editor](./Phone-Editor.md); tablets and computers get the full editor, and splitting the screen does not change that. **Mobile** in the workspace bar switches to the phone editor on any device.

**Medium** in the workspace bar switches to a calm layout with only the AI chat, **My Assets**, the **Viewer** and the **Timeline**, and hides the small buttons on the panel tabs. Press it again to get your own arrangement back. It never switches on by itself, and it is greyed out in the **Chat** layout.

## Gestures everywhere

| Gesture | Does |
|---|---|
| hold one finger still for half a second | opens the right-click menu (moving the finger a few pixels cancels it) |
| pinch outward on a panel (not the Timeline) | the panel fills the window; pinch inward to restore |
| swipe sideways on a panel with several tabs | shows the next or previous tab |
| hold a tab, then drag | moves the panel |
| double-tap a tab | opens the tab's menu |
| drag a divider between panels | resizes them |

The browser's own page zoom is switched off, so a pinch never zooms the whole page by mistake. To make text larger, use **Interface text size** in [Settings](./Settings.md).

## Timeline

| Gesture | Does |
|---|---|
| drag an empty part of a track | scrolls time and tracks |
| pinch with two fingers | zooms time around the point between your fingers |
| drag up or down on the track names | makes all video or all audio tracks taller or flatter |
| drag a clip | moves it at once |
| touch within about 10 pixels of a clip edge | trims that edge |
| double-tap a clip | the same as a double-click |
| drag the ruler or the playhead | scrubs |

A selected clip keeps its trim handles visible, because a finger cannot hover. More about moving and trimming: [Editing on the timeline](./Timeline-Editing.md).

## Preview

In Edit mode one finger moves the layer under it and two fingers zoom and move the view; see [On a tablet](./Preview-Edit.md#on-a-tablet). Outside Edit mode, a pinch fills the window with the Preview panel.

**Double-tap to undo:** a double-tap with one finger in the Preview undoes the last step when it lands in the left half of the screen, and redoes it in the right half. Taps on buttons, sliders, numbers and clips do not count. A short note shows what was undone.

In a 3D scene one finger orbits the camera and a pinch moves it closer. A camera clip's **Navigation** section in Properties has **Touch Overlay**: on-screen pads to walk and look around when **Mode** is set to **FPS**.

## Numbers and sliders

**Number fields:** drag up or sideways to change the value; with one more finger resting on the screen it changes 10 times faster, with two more 10 times finer. Tap to type a value. Double-tap resets to the default. Hold a finger still for half a second to set its range and default.

**Sliders** move only by their handle, which has a large touch area so you do not hit the track by mistake.

## Nodes and Media

The node canvas: one finger moves the view, a drag from a port connects a cable, a tap on a port shows its name. **Add** and **Delete** in the toolbar replace the right mouse button. More: [The node canvas](./Node-Canvas.md#move-around).

In the Media panel, **Import** opens the iPad's photo and file picker with one tap. Drag a file to the timeline to place it; hold a file for its menu; double-tap a composition to open it in the Timeline.

## Apple Pencil, keyboard and trackpad

The Pencil moves and trims clips, scrubs on the ruler and changes number fields and sliders. Scrolling and zooming the timeline, the undo double-tap and the panel pinch need a finger. The Pencil has no pressure or tilt functions.

With a keyboard attached, the [shortcuts](./Keyboard-Shortcuts.md) work; **Cmd** stands in for **Ctrl**. A trackpad behaves like a mouse.

## Keep your projects safe

On an iPad, Safari deletes the editor's stored data after seven days without a visit. The toolbar shows **Keep safe** until your project is protected: add the editor to the Home Screen and work from there. The steps: [iPhone and iPad: Home Screen first](./Project-Persistence.md#iphone-and-ipad-home-screen-first).

## Settings for touch

**Goo touch feedback** in **Settings → Appearance → Touch** puts a glassy droplet under each finger that swells when you touch and follows the finger like rubber; two fingers close together merge. It shows where you touch, for example in a screen recording. Off by default. It stays away when the system asks for reduced motion.

## Limits

- Keyframe diamonds on the timeline and the Curve Editor follow a mouse or trackpad, not a finger.
- No two-finger rotate in the Preview: rotate a layer with its **Rotation** value.
- On an iPad or iPhone an H.264 export uses at most 20 Mbit/s, whatever you set, without a message. The file goes to the Files app.
- Selecting several node cards with a drag needs a right mouse button.

## Technical details

- Touch is handled per surface; long press, panel pinch and the undo double-tap are app-wide.
- How the full editor and the phone editor are chosen and laid out: [Editor window internals](./UI-Panels-Internals.md). Testing on a real tablet from your computer: [LAN device testing](./LAN-Device-Testing.md).
