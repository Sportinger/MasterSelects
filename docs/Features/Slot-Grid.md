# Slot Grid

[Back to Index](./README.md)

12x4 live grid overlay for composition triggering, per-composition slot-playback settings (range, end behavior, crossfade), and multi-layer live playback.

---

## Overview

The Slot Grid sits on top of the Timeline panel and turns compositions into launchable slots.

- 4 rows map to playback layers `A` through `D`
- 12 columns provide launch positions per layer
- several decks (pages of 4 x 12 slots) can be switched next to the `Slot Grid` title
- grid/timeline transitions are animated through `slotGridProgress`
- each active layer keeps its own wall-clock playback state
- a composition marked as [Slot Output](#slot-output) shows what the grid plays, wherever it is nested (for example on the screens of a 3D stage)

---

## Opening The Grid

You can switch between the timeline and Slot Grid through:

- the dedicated toolbar toggle button
- `Ctrl+Shift+Scroll` / `Cmd+Shift+Scroll`

Zooming back into the timeline from the grid is only allowed while hovering a filled slot.

In the slot view the composition tab row of the timeline panel collapses. The `Slot Grid` bar then carries the timeline toggle (☰), the deck tabs and the `Preview` choice.

### Preview In The Slot View

`Preview` at the end of the `Slot Grid` bar sets what the preview shows while the grid is open:

- `Slot program`: only what the slots play (layers `A` to `D` with their faders), whatever composition is open.
- a composition (the open ones are listed): the preview shows that composition, and picking it makes it the active composition, as a click on its tab does. Live layers keep playing. A composition that nests a [Slot Output](#slot-output) shows the slots inside it (on the stage screens); any other shows the live slots over it, as in the timeline view.

Until you pick something, the preview shows the active composition if it nests a slot output, otherwise `Slot program`. The choice is kept in the browser (`localStorage`, `masterselects.slotPreviewSource`). Slot clicks, column launches, MIDI notes and empty-slot clicks never change the active composition or this choice; only double-click (`Open in Editor`) and zooming into a slot with `Ctrl+Shift+Scroll` open a slot in the editor.

---

## Decks

A deck is one page of the grid: 4 layers x 12 columns. The tabs `Deck 1`, `Deck 2`, ... sit next to the `Slot Grid` title, `+` opens a new empty deck.

- Switching decks only changes what the grid shows. Live layers keep playing, also those started on another deck.
- A slot plays on the layer of its row on every deck (row `B` of deck 2 plays on layer `B`).
- A green dot on a deck tab marks a deck with a slot playing right now.
- Slot indices run on across decks (`slotGridGeometry.ts`): deck 1 holds `0..47`, deck 2 `48..95`. `mediaStore.slotAssignments` keeps them, so decks are saved with the project. Labels on later decks carry the deck number (`2·A3`).
- Column launches (column header click) act on the shown deck.
- Decks that hold slots always show as tabs; an empty deck opened with `+` stays for the session.

---

## Slot Interaction

### Click Flow

Clicking a filled slot triggers it live:

1. its layer switches to the slot at once (a prepared slot shows on the next frame), with the slot's crossfade
2. the slot is selected and the Properties panel opens the `Slot Clip` tab
3. the editor keeps the composition it shows; double-click a slot (or `Open in Editor` in its context menu) to edit it

`window.__ENGINE_FLAGS__.useLiveSlotTrigger = false` brings back the older editor-first click, which opens the composition in the editor and activates it on its layer.

### Other Actions

- re-clicking the playing slot restarts it from the slot `trimIn` point (no reload, no fade)
- clicking an empty slot fades its layer out
- clicking a column header triggers every filled slot of that column; rows empty in that column fade out
- dragging moves or swaps slot assignments
- dragging media from the Media panel onto a slot creates and assigns a composition for that media
- each row has an opacity fader for its layer; the `M` fader in the corner sets the opacity of all layers together
- filled slots show a miniature timeline and live time overlay
- right-clicking a filled slot opens `Open in Editor`, `Map MIDI to Slot`, and `Remove from Slot`
- `Map MIDI to Slot` opens the MIDI Mapping panel and arms a pending MIDI-learn target for that slot; a binding is saved after MIDI input is learned

---

## Live Session

### Set Up Slots

1. Drag compositions (or media) onto the grid. Row `A` is the top layer, `D` the bottom one.
2. Click a slot to select it. The `Slot Clip` tab sets its range (`In`, `Out`), what happens at the end (`Loop`, `Hold`, `Clear`) and its transition.
3. Open the grid once before the show: every filled slot is prepared in the background (badge `Wa`), so a click shows it on the next frame.

### Transitions

- `Slot Clip` > `Transition` > `Crossfade` is the fade time when this slot replaces another slot on its layer. Default `1 s`, `0` is a hard cut.
- The new slot fades in above the old one; the old slot keeps playing until the fade ends.
- Clearing a layer (empty slot click) fades the old slot out over its own crossfade time.
- Clicking another slot during a fade continues from the current mix, without a jump.
- Column launches use the same fade per row.
- While a crossfade runs, the `Range` of the `Slot Clip` tab shows it once over the track: a bar fills over the fade time with `Crossfade in` / `Crossfade out`, the time and the slot on the other side, then fades away. Source: `layerPlaybackManager.getLayerTransition(layer)`.
- The setting is saved with the project.

### Triggering

- A click switches the layer before anything else happens; the editor does not switch.
- Prepared slots (badge `Wa`, playing `H`) start without loading. A slot that is not prepared yet loads first; until then the old slot stays on screen.
- Slots render at output resolution, also during playback.
- A slot fills the output whatever its composition size: a 3840×2160 slot in a 1920×1080 output is scaled to fit, as is a 1920×1080 slot in a 3840×2160 output. A slot with another aspect ratio is fitted whole and centred (bars at the sides or at the top and bottom). Its compositions keep their own layout inside it. (Before 2026-12-06 a slot larger than the output showed at its native pixel size, so a 4K slot in a 1080 output showed only its middle quarter and its inner compositions looked twice as wide.)
- Edits to a slotted composition reach its layer while it plays: the edited version replaces the playing one as soon as it has loaded.

### Knobs Per Slot

Each slot can have its own knob setup: the same controller knob drives opacity, speed or an effect parameter of the slot you just triggered, and something else in the next slot.

1. Trigger the slot (click). It is now the focused slot; the `Slot Clip` tab shows `Focused slot`.
2. Double-click it to open its composition in the editor, select a clip, right-click a parameter name > `Learn MIDI`, move the knob.
3. The knob now belongs to this slot: it fires only while this slot is the focused slot (the slot triggered last; a column launch focuses its top filled row). Knobs learned while no slot is focused, or on parameters outside the focused slot's composition, fire always.
4. `Slot Clip` > `Knobs` lists the slot's knobs (controller, parameter, range). `S` switches a knob between this slot only and every slot, `P` switches pickup.

- Pickup (soft takeover) is on for slot knobs (CC): after a slot change, a knob takes over only once it reaches the parameter's current value, so nothing jumps. Notes and unscoped knobs apply at once unless pickup is switched on.
- The MIDI Controller picture shows where each waiting knob or fader has to go: a dashed amber needle or cap at the parameter's value, an arc or arrow from the control's position to it, and a dimmed label until it has caught the value ([MIDI Controller Panel: Pickup](./MIDI-Controller-Panel.md#pickup-where-to-move-a-knob)).
- Duplicated slots (a slot composition copied with `Duplicate`) keep the clip ids of the original. Each still gets its own knobs: a slot knob's binding id carries its slot (`parameter:<composition id>/<clip id>:<property>`; unscoped knobs keep `parameter:<clip id>:<property>`), so learning the same parameter in another copy adds a knob instead of replacing one. A slot knob drives only the clip of its own composition: the copy playing on a live layer, or the editor while that copy is open, never the same-id clip of another copy (also during a crossfade between two copies). Unscoped knobs on such a clip drive every copy.
- A knob works whether its slot is playing on a layer, open in the editor, or both. Keyframed parameters keep their animation on a live layer.
- The right-click menu of a bound parameter shows the scope and pickup too; the MIDI Mapping panel marks slot knobs `focused slot only`.
- The scope belongs to the composition, not the grid position: moving a slot keeps its knobs.

### MIDI For Layers

- Right-click a row fader (`A`-`D`) or the `M` fader > `Learn MIDI`, then move a knob or fader on the controller.
- `Clear MIDI Binding` in the same menu removes it. The bindings are listed in the MIDI Mapping panel with range, invert and damping.
- Layer opacity and the master opacity multiply: `A` at 50 % with `M` at 50 % shows layer `A` at 25 %.

---

## Slot Clip Settings

Each slotted composition has its own slot-playback settings:

- `trimIn`
- `trimOut`
- `endBehavior`
- `transitionTime` (crossfade in seconds, `0` = cut)

The current defaults are:

- `trimIn = 0`
- `trimOut = composition duration`
- `endBehavior = loop`
- `transitionTime = 1`

These settings are stored in `mediaStore.slotClipSettings`, persisted with the project, and edited through the `Slot Clip` properties tab. Projects saved before `transitionTime` existed use the default.

Slot launches use the configured slot window, not the composition editor playhead. The `Slot Clip` tab renders the composition tracks, the active trim window, and the current layer playhead in the same timeline surface so the tab reflects the playback state used by `layerPlaybackManager`.

---

## Multi-Layer Playback

Each active slot layer runs independently from the global editor timeline.

- every layer keeps its own anchor time; layers keep running when the editor focus changes
- a layer plays its composition as a slot rig (`services/layerPlayback/slotRig.ts`): the composition restored with the editor's nested-composition loader and rendered through the same nested builder as a composition clip, so solids, text, effects with keyframes, masks, 3D models with the composition camera and nested compositions look as in the editor
- the rig's layer fits the program frame (`resolveSlotRigFitScale` in `slotRigRender.ts`): layer scale 1 means native source pixels, so the layer gets the scale that fits the slot composition into the preview's render reference (the active composition, or the output resolution without one). The inner compositions keep their own geometry; `tests/playwright/nested-compositions/nested-scale.spec.ts` pins both for the editor preview, export, live slots and warm decks
- MIDI live values reach the clips of a playing slot by their clip id in the slot composition
- only top-level audio of a slot plays; video elements follow the layer clock
- deactivating a layer releases its rig and media (a prepared rig goes back to its slot deck)

The playback is managed by `layerPlaybackManager`; crossfade timing lives in `services/layerPlayback/slotTransition.ts`.

---

## Slot Output

See how the slots play on a stage. A composition marked as slot output shows what the grid plays (layers `A` to `D`, with their faders, the `M` fader and the crossfades) wherever it is nested. Put it on the screens of a 3D stage, open the stage in the editor, and the screens change with every slot you trigger.

1. Create a composition for the program, for example `Slot-Ausgang` at the size of the screens' picture (3840×800 for a row of eight screens).
2. Right-click it in the Media panel > `Use as Slot Output`. It now shows a `Slot` badge. The same entry switches it off again.
3. Nest it on the screens of the stage, as you would nest any composition (crop each screen with its source rectangle as before).
4. Open the stage in the editor and switch to the Slot Grid. `Preview` in the bar shows the stage. Trigger slots: the preview keeps showing the stage, and the screens show the slots.

- While no slot plays, the slot output shows its own clips: put a still or a test pattern into it for the stage's resting picture.
- The slots fill the slot output's frame as they fill the program: a slot with another aspect ratio is fitted whole and centred.
- Without a slot output in the open composition the slot view shows only the program, as before, unless you pick the composition under [Preview](#preview-in-the-slot-view).
- A slot that plays the slot output composition itself shows its own clips.
- A slot that plays the stage itself (or any composition holding the slot output) cannot show itself on its own screens: inside that slot the screens stay empty, and the console says so once.
- Outputs that follow the preview (`Active Composition`, `Program`) show the stage while it is open with a live slot output, because they show what the preview shows. Outputs set to a composition or a slot are not affected.

**Tip:** a 3D stage view of the show and a rehearsal of the cues are the same session: trigger the cues with MIDI as usual, the stage follows.

### Technical details

- The flag is `Composition.slotOutput` (`true` or absent), saved with the project. From code or the AI bridge: `useMediaStore.getState().updateComposition(compositionId, { slotOutput: true })`; `{ slotOutput: undefined }` switches it off.
- `services/layerPlayback/slotOutput.ts` builds the inner layers of a composition clip that nests a slot output: `layerPlaybackManager.buildProgramLayers` stacks every live layer (incoming and fading-out slots) with `A` on top, fitted into the slot output's width and height (`programFrame` of `buildSlotRigLayer`). The hook sits in `buildLayerBuilderNestedLayers`, so it works at any nesting depth and also when the slot output has no clips of its own. The program is built once per frame and frame size; eight screens share it.
- `LayerBuilderService.buildLayersFromStore`: when the open composition nests a slot output (`clipsContainSlotOutput`, at any depth) and a slot is live, the preview builds the composition every frame (the program runs on the slots' clocks, not on the editor playhead) and merges no live layers on top, in the slot view and in the timeline view. In the slot view, `slotPreviewShowsProgram` (`stores/slotGridPanelStore.ts`) decides between the program-only view and the composition: `slotPreviewSource` is `'program'`, `'composition'` or `null` (automatic: composition when it nests a slot output). The bar control is `components/panels/slot-grid/SlotPreviewSelect.tsx`.
- A rig's root clip (track `SLOT_RIG_ROOT_TRACK_ID`, `slotRig.ts`) is the slot composition itself, not a nesting of it: the slot output hook skips it.
- Loop guard: while the program is being built, a slot output met inside a slot rig returns no layers and logs `Slot output "…" is inside a playing slot` once per composition.
- Audio, slot media sync, MIDI triggering and the Slot Grid behave as before: the slots still play in `layerPlaybackManager`; only where their picture is drawn changes.
- Limits: export, thumbnails, previews pinned to another composition and outputs set to a composition render the slot output with its own clips, because the live program exists only in the editor preview.
- Tests: `tests/unit/slotOutput.test.ts`, `tests/unit/slotPreviewSelect.test.tsx`, `tests/unit/slotGridLiveTrigger.test.tsx` (the active composition stays); the headless journey `tests/playwright/nested-compositions/slot-output.spec.ts` sets the flag in the Media panel, switches `Preview` and reads the stage and its screen from the preview pixels.

---

## Prepared Slots (Warm Decks)

On by default (`window.__ENGINE_FLAGS__.useWarmSlotDecks`). While the grid is mounted, `slotDeckManager` prepares a rig for every filled slot and prepares it again after the composition was edited. At most 8 rigs with video or audio stay prepared; the least recently used is released first (rigs without media have no cap).

These prepared rigs are not the decks above (pages of the grid). Their badges (tooltip `Preload:`) use these states:

| Badge | Meaning |
|------|---------|
| `C` | cold (released, prepared again on the next change) |
| `Wi` | warming |
| `Wa` | warm (ready to trigger) |
| `H` | hot (playing on its layer) |
| `F` | failed |
| `D` | disposed |

---

## Related Features

- [Timeline](./Timeline.md)
- [UI Panels](./UI-Panels.md)
- [Preview](./Preview.md)
- [Media Runtime](./Media-Runtime.md)
