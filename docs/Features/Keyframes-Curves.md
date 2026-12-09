[Back to Keyframes](./Keyframes.md)

# Curves and easing

Between two keys the value has to get from one to the other. Easing decides how: steadily, with a soft start, with a soft stop, or along a curve you draw yourself. In **Graph** mode you see every value as a curve and shape it with handles.

<figure class="docs-shot">

![The timeline in Graph mode below a solid clip: the Graph list on the left holds Position X (active) and Position Y; on the right the orange Position X curve runs through four keys, and the selected key at the playhead shows its two cyan Bezier handles. The grey Position Y curve runs behind it.](./assets/keyframes/graph-mode.webp)

  <figcaption>Graph mode: the <strong>Graph list</strong> picks the property, the orange <strong>curve</strong> shows its values over time, the <strong>selected key</strong> (red) shows its cyan <strong>Bezier handles</strong>, and inactive properties stay grey behind it.</figcaption>
</figure>

## Easing from the menu

Right-click a key on the timeline:

| Choice | The value… |
|---|---|
| **Linear** | moves at an even pace |
| **Ease In** | starts slowly |
| **Ease Out** | arrives slowly |
| **Ease In-Out** | starts and arrives slowly |
| **Motion Curves** | follows a ready-made curve: Sine, Cubic, Expo or Back |

The easing of a key shapes the way to the *next* key. Select several keys first to give them all the same easing.

The shape of a key in its row shows its easing: a square diamond is **Linear**, a rounded left side **Ease In**, a rounded right side **Ease Out**, and a round dot **Ease In-Out**.

## Graph mode

Click **Graph** at the right of the timeline toolbar, or press **G**. Double-clicking a key or a property row opens it too.

- The list on the left holds the animated values of the selected clip. Click one to make it the active curve.
- Drag a key up or down to change its value, left or right to move it in time. **Shift** keeps it on one axis.
- A selected key shows two handles. Drag them to bend the curve; the key then follows your own curve.
- Press **G** again to go back to the normal timeline.

The **Curves** panel shows the same curves in a panel of their own: open it from the **+** of any panel tab bar, under **Editing**. By touch, one finger moves a key or a handle, one finger on empty space scrolls through time, two fingers side by side zoom in time, and two fingers one above the other make the curves taller.

## Rotation path

Rotation keys have one more choice in the right-click menu:

| Choice | The turn… |
|---|---|
| **Shortest Path** | takes the short way round; cameras use it by default |
| **Continuous / Orbit** | keeps the full angle, so a key at 360° turns once around |

For a camera that circles an object: set a key, move the playhead, turn the camera around the object in the preview, set the next key, then right-click the *first* rotation key and choose **Continuous / Orbit**. The camera now circles around the point you turned it around. Next to a rotation key, **S** or **C** shows which path it uses. More about flying the camera: [Camera and lights](./3D-Camera-Lights.md).

## Hold

A held key keeps its value until the next key and then jumps, like a cut. You set it in the curve inspector of the [Node Workspace](./Node-Keyframes.md).

## Technical details

[Curve Editor](./Keyframes-Internals.md#curve-editor) · [Easing](./Keyframes-Internals.md#easing) · [Rotation Path](./Keyframes-Internals.md#rotation-path) · [Responsive curve editing](./Keyframes-Internals.md#responsive-curve-editing)
