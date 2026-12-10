# Transition Compositions

Every transition can be opened as a small composition: the two clips of the cut and the layers the transition adds, with all their keyframes, effects and masks. Change any of them to make the transition your own, for example a slower fade on one side or a mask with a different shape. Your clips keep their real timing; nothing is copied or rendered.

## Try it

1. Put a transition on a cut, for example a dissolve: [Dissolve transitions](./Transitions-Dissolve.md).
2. **Double-click** the transition in the timeline. Its composition opens in a new tab.
3. Inside you see the **Outgoing clip** and the **Incoming clip**, each over the full length of the transition, with the transition's **Generated keyframes**, effects and masks on them.
4. Move a keyframe, change an effect or add your own. The cut in the parent timeline plays the change straight away.

<!-- picture pending: kind=editor-shot; shows=an opened Blur Dissolve composition: two full-length clips stacked, their opacity keyframes and Gaussian Blur effects visible, the parent timeline tab beside it; callouts=1 Outgoing clip, 2 Incoming clip, 3 Generated keyframes; state=a Blur dissolve between two clips, double-clicked, opacity keyframes shown on both clips; caption=1 — Outgoing clip: the shot before the cut. 2 — Incoming clip: the shot after it. 3 — Generated keyframes: the transition's own moves, ready to change. -->

A transition from an older project first asks whether to upgrade it. **OK** upgrades and opens the new composition; **Cancel** opens the old one unchanged.

## What stays yours

- Keyframes, effects, masks and grades of your clips play through the transition as before: speed changes, reversed clips and held frames included.
- Things you add inside the composition stay when a newer MasterSelects updates the transition's template.
- A generated keyframe, effect or mask you changed also stays as you set it then.
- When you change a transition setting that alters the picture (its kind, or a parameter such as a wipe's direction), the composition is built again from the template. Changes you made inside it are replaced; only the browser console warns about it. Sound settings (**Include audio**, **Audio curve**) never rebuild it.
- A clip at 50 % opacity stays at 50 % through and after the transition.

## Datamosh

**Datamosh** is a real codec glitch, not an imitation: the motion of the next shot smears the picture of the last one. It starts at the cut, lasts 2 seconds at first (0.2 to 8), and has to be baked once.

**Codec Bake** – **Bake Datamosh** renders both clips, breaks the stream at the cut and imports the result into a **Datamosh** folder of your project. Preview and export then play it in real time. The line above the button says **Bake required**, shows the progress while baking, then the baked size and packet count (later **Codec artifact is ready**), or **Settings changed: rebake required**.

**Data Rate** – how rough the glitch is, 0.25 to 20 Mbps, default 8. Lower is rougher.

After you change the duration or the data rate, the bake is out of date: click **Rebake Datamosh**. Until then the transition shows the incoming clip.

The bake runs at the size of your composition. Only when a long transition would not fit in memory (about 3 seconds of 4K at 30 fps) does it bake smaller; the status line then names both sizes.

## Limits

- Where two partly see-through layers overlap inside a transition, such as a title over a title or an overlay over a keyed clip, the colour comes out slightly too bright.
- A transition whose source timing is broken leaves out the affected layer instead of guessing.

## Technical details

Preview, playback and export build the same composition, also for transitions you never opened, so a transition looks the same everywhere. More: [Transition compositions internals](./Transition-Compositions-Internals.md).
