# Adjustment layers

An adjustment layer changes every layer below it. It has no picture of its own: a grade, a blur or a glitch on it reaches all tracks underneath, for as long as the layer lasts on the timeline. Use it to grade a whole scene at once, to fade a look in and out, or to keep effects off your clips so you can change them in one place.

## Try it

1. Right-click empty space on the top video track and choose **Add Layer → Motion → Adjustment Layer**.
2. Stretch the **Adjustment Layer** over the part of the film it should change.
3. Open **Properties → Color** and grade, or add an effect in **Properties → Effects**. Everything below the layer changes.
4. Key its **Opacity** from 0 to 100 % to fade the look in.

**Tip:** give several adjustment layers on the same track the same label colour (right-click → **Label Color**). They then share their grade and their effects: change one and all change. More: [Tracks](./Timeline-Tracks.md#colours).

## What it changes

The layer works on the finished picture of everything below it, in the preview and in the export alike.

- **Effects:** almost every video effect works, effect graphs and recipes included. The few that need a clip of their own cannot run here: effects that read earlier frames of their own video (Slit Scan, Time Stack), effects that follow faces, hands or tracked points in a clip (Face Cables, Subject Highlight, HUD Tracker, CCTV, Rain Reveal, Stardust, Hand Particles, Motion Trails and the other tracking looks), effects that draw into a 3D scene (Flocking, Weave, Projector and others) and AI Edge Fill. The effect list leaves them out; if one is on the layer anyway, its card says "Skipped on this adjustment layer, the rest renders" with the reason.
- **Colour:** the **Color** tab grades everything below.
- **Masks** limit where the layer works. With a mask, the picture outside it stays untouched.
- Pixels an effect makes see-through stay see-through: a Chroma Key on an adjustment layer keys the whole picture below it.

## Options

The **Adjustment** tab holds the layer's own settings. Effects, Color and Masks have their usual tabs.

<!-- picture pending: kind=editor-shot; shows=an adjustment layer on the top track above two video clips, the picture below it graded cool blue, the Adjustment tab open in Properties; callouts=1 Adjustment Layer, 2 Blend, 3 Opacity, 4 Status; state=two video tracks with harbor_town and dancer_stage, an Adjustment Layer on a third track above both, a cool grade in its Color tab and a Gaussian Blur 4, Properties → Adjustment open; caption=1 — Adjustment Layer on the top track. 2 — Blend. 3 — Opacity. 4 — Status: what renders and what is skipped. -->

**Blend** – how the changed picture mixes with the picture below: **Normal**, **Multiply**, **Screen**, **Overlay** or **Add**. Normal replaces it; Screen or Add on a blurred copy gives a glow. Default Normal.

**Opacity** – how strongly the layer acts. 50 % mixes the changed and the original picture half and half. 0 to 100 %, default 100 %. It has a keyframe diamond.

**Status** – a line under **Adjustment 1.0** says what happens:
- **Render compatible** – everything on the layer renders.
- **Effects bypassed** – an effect that needs a clip of its own is skipped; its name and the reason follow.
- **Properties skipped** – a setting the layer cannot use is ignored (see below); the rest renders.
- **Render blocked** – the layer itself is broken and is left out. The reason follows.

## On a phone

With nothing selected, **Effects** adds an adjustment layer at the playhead. Select it, and **Effects**, **Filters** and **Adjust** all work on it: [Phone editor](./Phone-Editor.md).

## Limits

An adjustment layer always covers the whole frame. These settings do nothing on it; each one is named in the status line, above the effect cards and in the Export panel ("Adjustment layer … exports without …"):

- a position, scale or rotation (it renders as if untouched);
- 3D;
- a crop rectangle (use a mask to limit where it works);
- a transition;
- a 3D scene or an AI node in its node graph.

Blend modes other than the five above render as Normal. An opacity outside 0 to 100 % is held to that range.

## Technical details

The layer's effects run on the composite of the layers below (the accumulated frame), and the result replaces that frame through the layer's opacity and masks with its blend mode. Which effects are admitted, how values are checked and what the AI tools report: [Motion Design internals](./Motion-Design-Internals.md#effects-on-adjustment-layers).
