[Back to Nodes](./Node-Workspace.md)

# Face Cables and stabilization in nodes

After you have tracked a face, the graph shows what was made from it. You can steady a shot, switch that off again or rebuild the cables that hang from a face.

<figure class="docs-shot">

![Source, Face landmarks, Stabilization, Keyframes and Transform in a row; the cable after Stabilization is dashed.](./assets/nodes/stabilization-flow.svg)

<figcaption>The tracked face steadies the shot. Dashed: a saved result, not live.</figcaption>
</figure>

## Steady a face or lips

A clip with a stabilization bake has a **Stabilization** group with these steps.

1. Select the stabilization node. The inspector shows the clip, the tracking and the state of the bake.
2. Change the settings under **Next bake** and bake again. This replaces the keyframes of Position X, Position Y and Rotation Z. Undo brings the old ones back.
3. Click **Byp** to see the shot without it. The keys turn grey and stay editable.

The dashed cables show where the curves came from. Playback reads the saved curves, so new tracking needs a new bake. The inspector tells you when something has changed since.

## Change Face Cables

[Face Cables](./effects/face-cables.md) is a group with four parts: **Tracking**, **Surface & depth**, **Cable physics** and **Cable rendering**.

| You change… | What happens |
|---|---|
| colour, material, picture on the surface | shows at once |
| physics, smoothing, shapes | needs **Bake cables** again |

The old bake stays in use until the new one has worked.

**Reuse saved depth:** connect **Saved scene depth** from the Source card to **Depth to mesh**. The next bake skips the slow depth step. If the clip or the tracking has changed since, the bake refuses it.

**Reuse tracking:** connect **Face landmarks** from the Source card to smoothing, anchors or the face mesh.

## Time effects and the source clip

Slit Scan and Time Stack need other moments of a video, not just the current frame. They read them through a second cable, **Source clip** (amber). It comes straight from the Source card, so the effects in front of them do not show in it.

<figure class="docs-shot docs-clip">
<video src="./assets/effects/clips/slit-scan.mp4" poster="./assets/effects/clips/slit-scan.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="A dancer on a stage with the Slit Scan effect: parts of the picture show different moments"></video>
<figcaption>Slit Scan: different parts of the picture come from different moments.</figcaption>
</figure>

Text, shapes and nested compositions have no source clip. The card then says **No source clip** and the effect lets the picture through unchanged.

## Limits

- Stabilization can only be baked on an unlocked 2D clip with tracking, without a parent, crop or X/Y rotation.
- Older projects show **Baked · settings not recorded**: whether Face or Lips was used is not known.
- Switching stabilization off also corrects baked cables. Cables from older bakes need a new bake for that.
- Saved depth works only inside the Face Cables effect it belongs to.
- If the saved tracking is missing, run precise tracking again.
- Depth videos and body or hand tracking are not available as outputs of the Source card.

## Technical details

[How saved tracking and bakes are wired](./Node-Scene-Internals.md)
