# Timeline rulers

For developers and agents. User docs: [Play, zoom and mark: Rulers](./Timeline-Navigation.md#rulers), [Tempo, time signature and metronome](./Tempo-And-Metronome.md), [Annotations](./Annotations.md).

The timeline ruler is a stack of ruler lanes – **Time**, **Timecode**, **Frames**, **Bars + Beats** and **Tempo** – chosen from the **Rulers** checklist left of the View dropdown and saved per composition. Bars + Beats is projected through an editable tempo map (issue #257).

## Architecture

```text
RulerLanesMenu (checklist, grid resolution)
  └─ timeline store: rulerLanes, activeRulerLaneId, tempoMap   (per composition)
       └─ TimelineRuler.tsx: one 30 px DOM row per lane, visible window only
            ├─ Time / Timecode / Frames ── createLinearLaneTicks
            ├─ Bars + Beats ───────────── createBarsLaneTicks (TempoMap)
            ├─ Tempo ──────────────────── TempoRulerLane.tsx (editable flags)
            └─ annotation bars above the lanes (RulerAnnotationBars.tsx)
  body grid: createTimelineGridPlan (zoom-driven)  |  createBarsGridPlan (Bars + Beats on)
```

**Timebase rulers and the tempo map.** DAWs separate two things, and so does the timeline. Time, Timecode and Frames are linear: pure functions of time, evenly spaced in pixels. Bars + Beats is not a linear ruler; it is time projected through a sorted list of tempo and time-signature events. Once tempo can vary, beats and seconds cannot be converted with one formula: the tempo map is walked segment by segment (`secondsToBarBeat`, `barBeatToSeconds`, `iterateBarBeatLines` in `src/timeline/tempo/TempoMap.ts`), because four beats are a different number of seconds depending on where they sit. Stacked ruler rows that scroll and zoom together are the timeline's answer to "see them all", like Cubase's Ruler Tracks. References: Cubase ruler display formats, independent time displays and ruler tracks; Ardour "Representing Time"; Pro Tools tempo maps.

**Lanes.** `TimelineRuler.tsx` renders one 30 px DOM `.ruler-lane` row per enabled lane (not canvas), only for the visible window (viewport plus overscan, aligned to the device pixel ratio). Each lane keeps a fixed format; only its tick density follows the zoom. Clicking a non-Tempo lane marks it active (highlight only). The separate toolbar time/frames readout stays.

**Tempo lane.** `components/TempoRulerLane.tsx` draws the tempo and time-signature changes as flags. Its context menu adds, edits, ramps or deletes changes; flags that do not come from the project drag to bar positions (**Alt** allows free placement). Musical behaviour: [Tempo, time signature and metronome](./Tempo-And-Metronome.md).

**Annotation bars.** The active composition's annotation bars render above the lanes (`components/RulerAnnotationBars.tsx`; state and interactions in `hooks/useRulerAnnotations.ts`; overlays in `components/RulerAnnotationPortals.tsx`). Drag a bar to move it, drag its handles to trim (frame-quantized), double-click or **Enter**/**Space** to open the reader popover; the arrow keys nudge the focused bar or handle by one frame (**Shift**: ten). The ruler context menu adds **Add Annotation**, and on a bar **Link Annotation to Clip** and **Convert to Composition Annotation**. **Annotation Bars** in the timeline view menu hides them ([Annotations](./Annotations.md)).

**Body grid.** `src/components/timeline/utils/timelineGrid.ts` keeps the zoom-driven `createTimelineGridPlan()` for the non-musical grid; the lane tick generators are separate. With Bars + Beats on, `src/timeline/tempo/barsGrid.ts` supplies the tempo-map grid and its Bar, Beat, 1/8, 1/16 and triplet subdivisions (the **Grid resolution** of the Rulers menu). Lines thin out by spacing: `MIN_BEAT_TICK_PX` 14, `MIN_BAR_TICK_PX` 4, `MIN_BAR_LABEL_PX` 36.

**Chrome.** `src/components/timeline/components/TimelineRulerHeaderChrome.tsx` (note the `components/` segment) renders `TimelineControls` and `TimelineRuler` inside `.ruler-header` / `.time-ruler-wrapper`; the CSS height is lane count × 30 px.

**Piano roll.** The piano-roll editor builds its own Bars and Time ruler and tempo-synced grid on the same foundation (issue #249). It reads the same tempo map (`selectTempoMap`) and calls the same pure generators (`createBarsGridPlan`, `createBarsLaneTicks`, `createLinearLaneTicks`, `formatTimelineClock`), so bar numbers, timecodes and grid divisions match the timeline at the same musical positions, and both thin their lines at the same zoom thresholds. It does not reuse `TimelineRuler.tsx`, which is coupled to cache ranges, video-bake regions and the active-lane selection and has no keyboard column; only the generators. The adapter `components/pianoRoll/pianoRollGrid.ts` maps the piano roll's clip-local x-axis to absolute musical time. The piano-roll ruler has its own horizontal zoom, so only spacing differs. Its Bars lane draws a third, faintest tick tier at the active grid division, so the ruler shows what the grid below snaps to.

## Key files

| File | Role |
|---|---|
| `src/components/timeline/TimelineRuler.tsx` | lane rows and ticks |
| `src/components/timeline/RulerLanesMenu.tsx` | **Rulers** checklist, grid resolution |
| `src/components/timeline/components/TempoRulerLane.tsx` | Tempo lane flags and menu |
| `src/components/timeline/utils/timelineGrid.ts` | linear ticks, body grid, clock formats |
| `src/timeline/tempo/` | tempo map, bars grid, defaults, edits, remap |
| `src/stores/timeline/positioningUtils.ts` | snapping (`getSnappedPosition`) |
| `src/components/pianoRoll/pianoRollGrid.ts` | piano-roll adapter |

## Contracts and invariants

Three fields on `ProjectComposition` (`src/services/project/types/composition.types.ts`), beside `markers`, all optional for project files that omit them:

```text
tempoMap: { events: [{ id, time: 0, bpm: 60, numerator: 4, denominator: 4,
                       curve?: 'jump' | 'ramp' }] }
          // >= 1 event, sorted and unique by time; the first is pinned at 0.

rulerLanes: [{ id, format }]
          // ordered top -> bottom; format: 'time' | 'timecode' | 'frames' | 'bars' | 'tempo'.
          // unique per format.

activeRulerLaneId: string | null
          // the selected non-Tempo lane, used only for the lane highlight.
```

- **Defaults.** A new or migrated composition gets one Time lane (`ruler-lane-time`, active) and a tempo map with one event: 60 BPM in 4/4 (`DEFAULT_TEMPO_BPM`, `DEFAULT_TIME_SIGNATURE_*` in `tempoEdits.ts`). `normalizeRulerLaneState` (`rulerDefaults.ts`) is the migration: it fills missing fields on load, with no version bump.
- **One lane per format.** Lane ids are `ruler-lane-<format>`, stable across remove and re-add. Adding a format that is already there does nothing; the lane list is an ordered set of formats, the menu a checklist, the stacking order the list order. Loading drops duplicate formats.
- **Persistence through three field lists.** Runtime `TimelineState` → `CompositionTimelineData` (`createSerializableTimelineState`'s `Pick<>` in `src/stores/timeline/serialization/serializableTimelineState.ts`) → `ProjectComposition` (`projectSave.ts`, `load/loadTimelineHydration.ts`). The ruler fields are threaded through all three like `markers`, so they survive a composition switch, which round-trips through `CompositionTimelineData`.
- **Undo.** `historyStore` snapshots `markers`, `clips`, `tracks` and `tempoMap` through explicit field lists (`snapshotCapture.ts`, `snapshotApply.ts`, `historyStoreTypes.ts`). Ruler lanes and the active lane are view state and not undoable.
- **Snapping.** `getSnappedPosition` snaps to clip edges, the playhead and 0; with Bars + Beats on it also snaps to the visible tempo-map grid subdivision.

## Tests

- `tests/unit/timelineRulerLanes.test.ts`, `tests/unit/rulerDefaults.test.ts` – lanes, defaults, migration.
- `tests/unit/tempoMap.test.ts`, `tests/unit/tempoEdits.test.ts`, `tests/unit/tempoRemap.test.ts` – tempo map and its edits.
- `tests/unit/barsGridPlan.test.ts`, `tests/unit/timelineGrid.test.ts` – grids and ticks.
- `tests/unit/tempoRulerLane.test.tsx`, `tests/unit/TimelineRulerTouch.test.tsx` – Tempo lane and touch on the ruler.
- `tests/unit/pianoRollTempoLane.test.tsx` – the piano roll's tempo lane.

## Debugging

- The timeline store holds `rulerLanes`, `activeRulerLaneId` and `tempoMap` of the open composition; the media store's composition keeps the saved copy in its timeline data.
- A lane that disappears after switching compositions means a field list in the persistence chain lost it: check the three lists above.
- Bar numbers that differ between the timeline and the piano roll mean one side does not read `selectTempoMap` or the shared generators.
