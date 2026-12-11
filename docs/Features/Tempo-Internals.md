# Tempo internals

For developers and agents. User docs: [Tempo and metronome](./Tempo-And-Metronome.md).

## Architecture

One tempo map per composition drives everything musical: the Bars + Beats ruler, the body grid, snapping, the MIDI remap, the piano-roll ruler and the metronome all read the same projection (`TempoMap.ts`), so they can never disagree.

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 230" role="img" aria-labelledby="tempo-arch-title">
<title id="tempo-arch-title">The tempo map in the timeline store feeds the projection in TempoMap.ts. The projection feeds the grid and snapping, the MIDI remap and the metronome scheduler.</title>
<defs><marker id="tempo-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="80" width="150" height="70" rx="6" />
<text x="85" y="110" text-anchor="middle">tempoMap</text>
<text x="85" y="132" text-anchor="middle" class="docs-diagram-muted">tempoSlice</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="220" y="80" width="150" height="70" rx="6" />
<text x="295" y="110" text-anchor="middle">Projection</text>
<text x="295" y="132" text-anchor="middle" class="docs-diagram-muted">TempoMap.ts</text>
<path d="M160 115 L216 115" stroke="currentColor" stroke-width="1.5" marker-end="url(#tempo-arch-arrow)" />
<rect class="docs-diagram-clip" x="440" y="10" width="190" height="56" rx="6" />
<text x="535" y="43" text-anchor="middle">Grid and snapping</text>
<rect class="docs-diagram-clip" x="440" y="88" width="190" height="56" rx="6" />
<text x="535" y="121" text-anchor="middle">MIDI remap</text>
<rect class="docs-diagram-clip" x="440" y="166" width="190" height="56" rx="6" />
<text x="535" y="199" text-anchor="middle">Metronome</text>
<path d="M370 105 L436 40" stroke="currentColor" stroke-width="1.5" marker-end="url(#tempo-arch-arrow)" />
<path d="M370 115 L436 116" stroke="currentColor" stroke-width="1.5" marker-end="url(#tempo-arch-arrow)" />
<path d="M370 125 L436 192" stroke="currentColor" stroke-width="1.5" marker-end="url(#tempo-arch-arrow)" />
</svg>
<figcaption>The tempo map is project content; everything musical reads its projection.</figcaption>
</figure>

### Three ideas

**BPM sets duration; the time signature only groups.** A quarter note's length comes from the BPM. The time signature says how beats group into bars and which note value is counted; it changes no duration. Content is therefore anchored to its quarter-note position, not its (bar, beat) address: a meter change moves nothing (also in 6/8, where the counted beat changes from a quarter to an eighth), a tempo change moves content by the tempo ratio alone, and both at once move it by the tempo ratio only. `remapAcrossMaps` in `tempoRemap.ts`.

**MIDI is musical, media is linear.** A tempo change rewrites MIDI clip windows, note starts and durations and the four CC automation lanes. Video, audio and image clips keep their seconds. Both land in one undo entry with the tempo edit. Durations are never scaled by a factor: an end is remapped and the remapped start subtracted, the only correct answer across a tempo boundary.

**A tempo mark is a musical object.** A flag means "90 BPM at bar 11", not "at 40 seconds". Every edit re-anchors (`reanchorTempoEvents` in `tempoEdits.ts`): each event's quarter position is read from the previous map, then its seconds are rebuilt under the new tempo profile, so a ramp placed on bar 11 does not drift to bar 11.5. The exception is an explicitly set position: an inserted or dragged flag (`pinnedEventId`) lands where it was dropped, and everything after it keeps its musical spacing from it. Tempo, meter and curve edits pin nothing.

### Ramps

A `ramp` event is reached by interpolation: the tempo glides linearly in time from the previous event's BPM to this one across the interval leading into it. A `jump` (the default) is an instant step. Elapsed beats are therefore quadratic in time through a ramp; `TempoMap.ts` integrates that and solves the inverse (beat → seconds) in closed form, so it stays exact without iteration. The interval's length is its quarters divided by the average of both tempos: 8 quarters from 60 to 120 BPM take 5.33 s instead of 8 s.

### Grid and snapping

- An enabled **Bars + Beats** ruler wins the body grid; `activeRulerLaneId` only controls the lane highlight. Bars replace the time grid rather than overlaying it.
- Grid lines thin by pixel spacing with the same thresholds as the ruler ticks (`MIN_BEAT_TICK_PX` in `barsGrid.ts`): subdivisions drop first, then beats, then bars thin to every n-th bar (`ceil` of the minimum spacing over the bar width in `barsGrid.ts`). Snapping uses the same candidates (`collectBarsGridSnapTimes`), so a reader can only snap to a visible line.
- Grid snapping uses a pixel threshold (`TIMELINE_GRID_SNAP_THRESHOLD_PX` = 10 px, converted by zoom in `positioningUtils.ts`), not the fixed `SNAP_THRESHOLD_SECONDS` of clip edges and the playhead: a 1/16 at 120 BPM is 0.125 s apart, narrower than that window, so a seconds threshold would leave overlapping capture zones permanently engaged.
- Both snap paths are covered: `getSnappedPosition` (clip drags) and `resolveTimelineClipPointerTime` (tool interactions).
- **Piano roll.** It keeps its own toggle and division (`pianoRollSnapEnabled`, `pianoRollGridSubdivision`, default on and 1/16). Snapping there is a quantizer, not a magnet: with the toggle on, the dragged edge always lands on the nearest visible line. It applies to drawing, moving, group moves (only the anchor snaps) and resizing. The content-time ↔ absolute-time round trip is in `pianoRollSnap.ts`.

### Metronome

A look-ahead scheduler (`metronomeScheduler.ts`, the same pattern as `midiPlaybackScheduler`): a 25 ms timer schedules clicks 0.12 s ahead on a timeline ↔ AudioContext anchor, re-anchors on a seek of more than 0.25 s, stays silent at speeds other than 1x and keeps a dedup set so a beat inside two consecutive windows fires once. Beat times come from `iterateBarBeatLines`, so meter, mid-window tempo changes and ramps need no extra math. The voice (`metronomeVoice.ts`) is one oscillator and a gain with a 40 ms decay: 1000 Hz at full level on the downbeat, 800 Hz at 0.7 otherwise. No assets.

## Key files

| Piece | File |
|---|---|
| Projection (bars, beats, quarters, ramps) | `src/timeline/tempo/TempoMap.ts` |
| Edit invariants, re-anchoring, defaults | `src/timeline/tempo/tempoEdits.ts` |
| MIDI follows tempo | `src/timeline/tempo/tempoRemap.ts` |
| Grid geometry, snap candidates | `src/timeline/tempo/barsGrid.ts` |
| Ruler lane defaults, migration | `src/timeline/tempo/rulerDefaults.ts` |
| Store actions (with history) | `src/stores/timeline/tempoSlice.ts` |
| Tempo lane | `src/components/timeline/components/TempoRulerLane.tsx` |
| Rulers menu | `src/components/timeline/RulerLanesMenu.tsx` |
| Body grid | `src/components/timeline/components/TimelineTrackGridCanvas.tsx` |
| Piano-roll snapping | `src/components/pianoRoll/pianoRollSnap.ts`, `PianoRollSnapControls.tsx` |
| Piano-roll tempo lane | `src/components/pianoRoll/PianoRollRuler.tsx` |
| Metronome | `src/services/audio/metronomeScheduler.ts`, `src/engine/audio/metronomeVoice.ts`, `src/components/timeline/MetronomeButton.tsx` |

## Contracts and invariants

```ts
TempoEvent {
  id: string          // stable identity for editing, dragging and React keys
  time: number        // seconds; sorted ascending; the first event is pinned at 0
  bpm: number         // clamped to [20, 999]
  numerator: number   // clamped to [1, 32]
  denominator: number // 1 | 2 | 4 | 8 | 16 | 32
  curve?: 'jump' | 'ramp'   // absent reads as 'jump'
}
```

- A new flag inherits the tempo and meter in effect at its position. Typed values are clamped without a message (1500 → 999, 40/4 → 32/4); a denominator that is not a power of two snaps to the nearest legal one in the model, the lane's parser refuses it.
- One pure module (`tempoEdits.ts`) enforces the invariants on every path: at least one event, the first pinned at 0 and never a ramp, sorted and unique by time, unique ids, clamped values. Writing onto an occupied position replaces the event there.
- A fresh composition starts at 60 BPM in 4/4 (`DEFAULT_TEMPO_BPM`), a placeholder that makes a bar exactly 4 s.
- The editable range is deliberately not `MIN_TEMPO_BPM` / `MAX_TEMPO_BPM` (60 / 200) from `services/audio/beatOnset/beatGridEstimation.ts`: those are octave-folding bins for beat detection and would reject a 40 BPM largo or a 240 BPM drum'n'bass track.
- `id` and `curve` are optional in the saved project and backfilled on load by `normalizeRulerLaneState`; projects without ruler lanes get defaults, without a version bump.
- Tempo edits are content: every action captures one history snapshot after the change. Ruler lane toggles are view state and stay out of undo.
- Project content, per composition: the tempo map, the ruler lanes and the active lane. Per-user `localStorage` view state: metronome on/off, volume (default 0.6) and mode (`beats` or `bars`), the timeline grid subdivision (default `beat`), the piano-roll snap toggle and division.
- **The click never touches the master bus.** Its `GainNode` connects straight to `AudioContext.destination`; it shares the context through `ensureSharedContext()` but registers no node route, so it cannot reach master metering, master effects, the limiter or a master tap. Export renders through a separate offline path, and an `isExporting` guard sits on top.

## Tests

| Area | Tests |
|---|---|
| Projection, ramps | `tests/unit/tempoMap.test.ts` |
| Invariants, re-anchoring | `tests/unit/tempoEdits.test.ts` |
| MIDI remap | `tests/unit/tempoRemap.test.ts` |
| Grid plan, snapping | `tests/unit/barsGridPlan.test.ts`, `tests/unit/timelineGrid.test.ts` |
| Ruler lanes, tempo lane | `tests/unit/timelineRulerLanes.test.ts`, `tests/unit/rulerDefaults.test.ts`, `tests/unit/tempoRulerLane.test.tsx` |
| Shift and Alt | `tests/unit/timelineSnappingModifiers.test.ts` |
| Piano roll | `tests/unit/pianoRollSnap.test.ts`, `tests/unit/pianoRollGrid.test.ts`, `tests/unit/pianoRollTempoLane.test.tsx` |
| Metronome | `tests/unit/metronomeScheduler.test.ts`, `tests/unit/metronomeButton.test.tsx` |

## Debugging

- **A flag drifts off its bar** after an edit: check that the edit went through `updateTempoEvent` or `insertTempoEvent` (both re-anchor) and that only a drag or insert passes `time`.
- **Snapping feels sticky or dead** at a fine grid: grid snapping must use the pixel threshold, clip edges the seconds threshold; compare both paths named above.
- **No click:** the scheduler runs only while playing at 1x, with `metronomeEnabled` on and `isExporting` off.
