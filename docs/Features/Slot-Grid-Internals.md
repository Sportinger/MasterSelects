# Slot Grid internals

For developers and agents. User docs: [Slot Grid](./Slot-Grid.md).

## Architecture

The Slot Grid is a launch surface over `mediaStore.slotAssignments`. A click hands a composition to `layerPlaybackManager`, which plays it on one of four live layers (`A`–`D`), each on its own wall clock, independent of the editor's timeline and playhead.

```text
SlotGrid.tsx (click, column, empty slot)
  └─ layerPlaybackManager.ensureLayer / releaseLayer (transition: true)
       ├─ slotDeckManager: hands over a prepared ("warm") rig, else builds one
       ├─ slotRig.ts: the composition restored with the nested-composition loader
       ├─ slotTransition.ts: crossfade opacity of incoming and outgoing slot
       └─ LayerBuilderService: live layers merged over the editor's layers,
          or drawn inside a slot output composition (slotOutput.ts)
```

- **Slot rig.** A layer plays its composition as a slot rig (`services/layerPlayback/slotRig.ts`): the composition is restored with the editor's nested-composition loader and rendered through the same nested builder as a composition clip. Solids, text, keyframed effects, masks, 3D models with the composition camera and nested compositions look as in the editor. The rig's root clip (track `SLOT_RIG_ROOT_TRACK_ID`) is the slot composition itself, not a nesting of it.
- **Fit.** `resolveSlotRigFitScale` (`slotRigRender.ts`) scales the rig layer so the slot composition fills the preview's render reference (the active composition, or the output resolution without one): layer scale 1 means native source pixels. Other aspect ratios are fitted whole and centred; inner compositions keep their own geometry.
- **Clock.** Every layer keeps its own anchor time (`playbackTiming.ts`); `resolvePlaybackWindow` applies the slot's `trimIn`/`trimOut`/`endBehavior`, never the composition editor's playhead. Only top-level audio of a slot plays; video elements follow the layer clock.
- **Crossfade.** `slotTransition.ts` fades the incoming slot in above the outgoing one; a slot launched on an empty layer fades in from nothing over the same time. The outgoing slot stays nearly opaque until late in the fade, so two opaque full-frame slots mix without a dip toward the layers below. An interrupted fade continues from its current opacity (`SlotFade.from`). `layerPlaybackManager.getLayerTransition(layer)` feeds the Crossfade bar of the Slot Clip tab.
- **Prepared rigs (warm decks).** While the grid is mounted, `slotDeckManager` prepares a rig for every filled slot and prepares it again after the composition was edited. At most `SLOT_DECK_MEDIA_CAP` (8) rigs with video or audio stay prepared; the least recently used unpinned rig is released first. Rigs without media have no cap. States: `cold` (unloaded by the cap, or a rig without one), `warming`, `warm`, `hot` (on a live layer), `failed`, `disposed` (the slot was emptied or moved); badges `C`, `Wi`, `Wa`, `H`, `F`, `D`. A layer that lets go of a rig returns it to its deck, paused and still warm. These prepared rigs are unrelated to the decks of the grid (pages of 4 × 12 slots).
- **Decks.** Slot indices run on across decks (`stores/mediaStore/slotGridGeometry.ts`): deck 1 holds `0..47`, deck 2 `48..95`. A deck's view state (`activeDeck`, `openedDecks`) lives in `stores/slotDeckViewStore.ts` and is not saved; decks that hold slots always show.
- **Slot output.** `Composition.slotOutput` (`true` or absent, saved with the project) marks a composition that shows the live program wherever it is nested. `services/layerPlayback/slotOutput.ts` builds its inner layers: `layerPlaybackManager.buildProgramLayers` stacks every live layer (incoming and fading-out slots) with `A` on top, fitted into the slot output's size (`programFrame` of `buildSlotRigLayer`). The hook sits in `buildLayerBuilderNestedLayers`, so it works at any depth and when the slot output has no clips of its own. The program is built once per frame and frame size; eight screens share it.
- **Preview in the slot view.** `LayerBuilderService.buildLayersFromStore`: when the open composition nests a slot output (`clipsContainSlotOutput`, any depth) and a slot is live, the preview builds the composition every frame on the slots' clocks and merges no live layers on top. In the slot view `slotPreviewShowsProgram` (`stores/slotGridPanelStore.ts`) decides between program and composition: `slotPreviewSource` is `'program'`, `'composition'` or `null` (automatic). The choice is kept in `localStorage` under `masterselects.slotPreviewSource`.
- **Panel modes.** `TimelineSlotPanelHost` gives each timeline dock panel a local mode, `timeline` or `slot-grid`, saved in the panel data as `timelineSurfaceMode`. The Live workspace (`stores/dockStore/liveLayoutDefaults.ts`) starts its timeline panel in `slot-grid`. The grid/timeline morph animates through `slotGridProgress`.

## Key files

| File | Role |
|---|---|
| `src/components/timeline/SlotGrid.tsx` | grid, clicks, drag and drop, context menu |
| `src/components/panels/slot-grid/` | panel host, deck tabs, Preview choice |
| `src/components/panels/properties/SlotClipTab.tsx` | Slot Clip tab; `SlotClipKnobs.tsx` its Knobs section |
| `src/services/layerPlaybackManager.ts` | live layers, clocks, program layers |
| `src/services/layerPlayback/` | rig, fit, timing, crossfade, slot output |
| `src/services/slotDeckManager.ts` | prepared rigs and their cap |
| `src/stores/mediaStore/slices/slotSlice.ts` | slot assignments, move and swap |
| `src/stores/mediaStore/slices/slotClipSettingsModel.ts` | slot settings defaults and limits |

## Contracts and invariants

- **Slot clip settings** (`mediaStore.slotClipSettings`, per composition, saved with the project): `trimIn` (default 0), `trimOut` (default composition duration), `endBehavior` (`loop` default, `hold`, `clear`) and `transitionTime` (seconds, default `DEFAULT_SLOT_TRANSITION_SECONDS` = 1, 0 = cut, at most `MAX_SLOT_TRANSITION_SECONDS` = 10). The Crossfade slider runs to 4 s, its number field to 10 s. Projects without `transitionTime` use the default. The range is at least 0.05 s.
- **The active composition stays.** Slot clicks, column launches, MIDI notes and empty-slot clicks never change the active composition or the Preview choice. Only double-click (`Open in Editor`) and `Ctrl+Shift+Scroll` up over a filled slot open a slot in the editor.
- **Restart without reload.** Clicking the playing slot restarts it from `trimIn`: no reload, no fade.
- **Stop is not release.** `stopLayer` (Slot Clip **Stop**) returns the layer to `trimIn` and holds it on screen; `releaseLayer` (empty-slot click) takes it off with a fade.
- **Media drops.** `assignMediaFileToSlot` makes a composition of the file's size (60 s for a still), sets its slot settings, displaces a composition already in that slot (it stays in the project, unassigned) and opens the new composition in the editor.
- Layer and master opacity (`layerOpacities`, `masterLayerOpacity`) are session state, reset with each project.
- **Slot knobs.** A slot knob's binding id carries its slot: `parameter:<composition id>/<clip id>:<property>`; unscoped knobs keep `parameter:<clip id>:<property>`. A slot knob drives only the clip of its own composition (the copy on a live layer, or the editor while that copy is open), also during a crossfade between two copies of a duplicated slot. Unscoped knobs on such a clip drive every copy. The focused slot (`mediaStore.focusedSlotCompositionId`) is the slot triggered last; a column launch focuses its top filled row. Pickup (`binding.pickup`) applies to CC bindings only and is on for slot knobs. MIDI live values reach the clips of a playing slot by their clip id in the slot composition.
- **Slot output loop guard.** While the program is built, a slot output met inside a slot rig returns no layers and logs `Slot output "…" is inside a playing slot` once per composition. The rig's root clip is skipped by the slot output hook.
- **Slot output outside the preview.** Export, thumbnails, previews pinned to another composition and outputs set to a composition render the slot output with its own clips: the live program exists only in the editor preview.
- **Editing a live slot.** Edits to a slotted composition reach its layer: the edited rig replaces the playing one as soon as it has loaded.
- Layer and master opacity multiply. Their MIDI targets live in `midiSlotLayerTargets`.
- **Wheel switch.** The timeline zooms out into the grid on `(Ctrl or Cmd) + Shift` + wheel down (`useTimelineZoom.ts`); the grid zooms back in on `Ctrl+Shift` + wheel up over a filled slot (`SlotGrid.tsx`, `ctrlKey` only).

## Tests

- `tests/unit/slotGridLiveTrigger.test.tsx` – live click, column launch, the active composition stays.
- `tests/unit/slotLiveSession.test.ts`, `tests/unit/slotDeckRigs.test.ts` – layers, crossfades, prepared rigs.
- `tests/unit/slotRigFitScale.test.ts` – fit to the program frame.
- `tests/unit/SlotClipTab.test.tsx`, `tests/unit/slotClipKnobs.test.tsx`, `tests/unit/midiSlotScope.test.ts`, `tests/unit/midiSlotDuplicates.test.ts` – Slot Clip tab and slot knobs.
- `tests/unit/slotGridGeometry.test.ts`, `tests/unit/slotDeckTabs.test.tsx`, `tests/unit/slotGridPanel.test.tsx`, `tests/unit/timelineSlotPanelHost.test.tsx` – decks and panel modes.
- `tests/unit/slotOutput.test.ts`, `tests/unit/slotPreviewSelect.test.tsx` – slot output and Preview choice.
- `tests/playwright/nested-compositions/slot-output.spec.ts` sets the flag in the Media panel, switches Preview and reads the stage and its screen from the preview pixels; `nested-scale.spec.ts` pins the fit for the editor preview, export, live slots and prepared rigs.

## Debugging

- `window.__ENGINE_FLAGS__.useLiveSlotTrigger = false` brings back the older editor-first click, which opens the composition in the editor and activates it on its layer.
- `window.__ENGINE_FLAGS__.useWarmSlotDecks = false` turns off prepared rigs; slots then load on click.
- A slot's tooltip shows its rig state and decoder mode (`Preload: warm / …`).
- From code or the AI bridge, mark a slot output with `useMediaStore.getState().updateComposition(compositionId, { slotOutput: true })`; `{ slotOutput: undefined }` switches it off.
