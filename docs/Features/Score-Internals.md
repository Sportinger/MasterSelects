# Score internals

For developers and agents. User docs: [Score Tracks](./Score-Tracks.md).

## Architecture

A score clip is a data-only clip (`source.type === 'score'`, a placeholder file, like MIDI, solid and text clips) whose notation lives in `clip.scoreData`. A double-click opens a same-origin popup that shares the JS heap and the Zustand store with the editor; the popup edits through framework-free controllers around one engine and writes whole-score snapshots back to the store.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 210" role="img" aria-labelledby="score-arch-title">
<title id="score-arch-title">The score clip's scoreData in the timeline store is loaded by ScoreEditorEngine in the popup. Controllers edit through the engine, VexFlowScoreRenderer draws SVG, and updateScoreData writes whole snapshots back to the store.</title>
<defs><marker id="score-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="70" width="160" height="70" rx="6" />
<text x="90" y="100" text-anchor="middle">clip.scoreData</text>
<text x="90" y="122" text-anchor="middle" class="docs-diagram-muted">timeline store</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="270" y="70" width="180" height="70" rx="6" />
<text x="360" y="100" text-anchor="middle">ScoreEditorEngine</text>
<text x="360" y="122" text-anchor="middle" class="docs-diagram-muted">popup window</text>
<rect class="docs-diagram-clip" x="270" y="0" width="180" height="46" rx="6" />
<text x="360" y="28" text-anchor="middle">Controllers</text>
<rect class="docs-diagram-clip" x="540" y="70" width="170" height="70" rx="6" />
<text x="625" y="100" text-anchor="middle">VexFlow SVG</text>
<text x="625" y="122" text-anchor="middle" class="docs-diagram-muted">renderer</text>
<path d="M170 95 L266 95" stroke="currentColor" stroke-width="1.5" marker-end="url(#score-arch-arrow)" />
<text x="190" y="88" class="docs-diagram-muted">load</text>
<path d="M266 120 L174 120" stroke="currentColor" stroke-width="1.5" marker-end="url(#score-arch-arrow)" />
<text x="182" y="140" class="docs-diagram-muted">updateScoreData</text>
<path d="M360 46 L360 66" stroke="currentColor" stroke-width="1.5" marker-end="url(#score-arch-arrow)" />
<path d="M450 105 L536 105" stroke="currentColor" stroke-width="1.5" marker-end="url(#score-arch-arrow)" />
<rect class="docs-diagram-clip" x="270" y="160" width="180" height="46" rx="6" />
<text x="360" y="188" text-anchor="middle">ScorePlayer</text>
<path d="M360 140 L360 156" stroke="currentColor" stroke-width="1.5" marker-end="url(#score-arch-arrow)" />
</svg>
<figcaption>The popup edits through one engine and commits whole snapshots; the store's history is the only undo.</figcaption>
</figure>

### Track and clip

- **+ Add Score Track** sits in the track context menu (`trackContextMenu.ts`) beside the Video, Audio and MIDI entries; the empty space below the last header opens an add-only menu with the same four entries.
- Score tracks render at the bottom of the audio section (`isAudioSectionTrackType`), join the audible mute/solo group (`isAudibleTrack`), use the `stack` overlap policy like MIDI and reject external media drops.
- Their header is the MIDI mixer header with a beamed-note badge (`ScoreTrackTypeIcon`); only the MIDI instrument selector is left out. The identity tint is `--score-color` in `src/styles/tokens.css`, mirrored as `SCORE_TRACK_COLOR` in `src/components/timeline/trackColor.ts`.
- The **MIDI Pencil** (`midi-draw`) draws on score tracks too: `useMidiClipDraw` → `addScoreClip` in `src/stores/timeline/midiClipSlice.ts`; a click without drag makes a 4 s clip.
- Score tracks get no Properties tabs (Controls, Instrument and Effects are `type === 'midi'` only in `properties/index.tsx`), are not listed in the Audio Mixer, and the AI `createTrack` tool does not create them. Their pan, fader and track-effect controls show only in the advanced audio layer (`audioLayerAdvancedMode`).
- `createTimelineTrack` stamps `midiInstrument` (Wavetable Synth, GM Acoustic Grand Piano) on score tracks; `setTrackMidiInstrument` accepts both MIDI and score tracks.

### Notation model

`ScoreData` (`src/types/scoreClip.ts`, `schemaVersion: 1`) is plain JSON: measures of Chord and Rest slots with enharmonic pitch spelling (`step`, `alter`, `octave`), exact-fraction beat positions (rational time, tuplet-safe), ties, dots, articulations, stem overrides and per-measure tuplets. The model logic in `src/services/score/` has no framework: `ScoreModel` (slot CRUD, `toScoreData` / `fromScoreData`), `restFill` (measures always full), `tupletOps`, `CollisionDetector`, `NoteEntryCoordinator` (beat entry, tie splitting across barlines, erosion) and the `fraction`, `pitchSpelling`, `musicUtils` and `beatMap` utilities. A new model is 4/4, C major, 120 BPM; the placeholder sheet has four measures (`createPlaceholderScore` in `ScoreEditor.tsx`). Measures are created only by `ensureMeasureExists` in `NoteEntryCoordinator` (up to 20 per call) when a note overflows the last barline; no UI calls `addMeasure`. Keyboard entry (letters, `r`, Shift+letter) needs a selected note or rest as its anchor; at the end of the score it places nothing. Entering a rest where a rest already stands replaces it.

### Editor window

`ScoreEditorBoot.ts` opens or focuses one popup per clip (modelled on the piano-roll boot) and lazy-loads `ScoreEditor.tsx`. A clip without `scoreData` opens the placeholder and writes it to the store on the first edit.

- **Controllers.** `ScoreSelectionController`, `ScorePaletteController`, `ScoreKeyboardController`, `ScoreMouseController` and `scoreShortcuts` drive `ScoreEditorEngine` (`src/services/score/ScoreEditorEngine.ts`: duration changes with rest backfill and erosion, overflow tie-splits, ties, articulations, stems) and `MouseNoteEntry` (pixel entry: same pitch replaces, another pitch joins the chord, a rest is replaced). All listeners bind to the popup's own document.
- **Commits.** Every mutation commits the whole score through `updateScoreData(clipId, scoreData, { captureHistory?, description? })`. Live drags pass `captureHistory: false` and the final commit captures one undo snapshot (the piano-roll pattern). External changes to the clip's data reload the editor. A note-head drag is one undo step.
- **Zoom** steps through `SCORE_ZOOM_LEVELS` (0.5 to 2) in `ScoreRenderCoordinator.ts`. It is pure SVG viewBox scaling: layout runs at the logical width (container ÷ zoom), so hit testing and layout ignore zoom.
- **Touch hosts** embed the editor with a `touchBar` and run every shortcut action by name (`ScoreShortcutManager.run(action)`); the [phone editor](./Phone-Editor.md#sound-range-recording-and-notation) uses this.

### Rendering

`VexFlowScoreRenderer` (`src/services/score/render/`) redraws the full score as SVG on every change: `scoreLayout` (proportional measure widths and line breaks against the live container width), `scoreNoteFactory` (StaveNotes with accidental display, dots, articulation order) and `scoreSpanners` (bracketed tuplets and stock `StaveTie` ties: same pitch only, two partial arcs across a line break).

Everything VexFlow can decide is left to it: beaming is `Beam.generateBeams` with the time signature's default groups, stems are `autoStem` (the model's flip override goes through `setStemDirection`), tie curves are the StaveTie default and whole-measure rests use `alignCenter`. The one deliberate exception is the accidental display policy (measure-context suppression, courtesy naturals, tie suppression), which is editor semantics, not engraving. After each render the renderer exposes a snapshot (note refs, staves, tuplets, measure bounds, line layout). Selection and the ghost note are applied as VexFlow styles before drawing, never by recolouring the SVG afterwards; the ghost draws into its own non-interactive group.

Each StaveNote carries its model slot id as element id (`<g class="vf-stavenote" id="vf-<slotId>">`), and `ScoreHitTester.ts` hit-tests on live Stave and StaveNote geometry plus those ids, with no harvested bounding-box registry.

### Sound

Auditions use the piano-roll path: `previewMidiNote(track.midiInstrument, midi, velocity, trackId)` fires on click-select, every entry and every pitch change. `midiPlaybackScheduler.preview` routes score tracks through their track bus (volume, pan, EQ, effects, master).

**Play** runs `scoreToEvents(score)` (`src/services/score/scoreToEvents.ts`): tuplet-exact timing via `actualDuration`, same-pitch tie chains merged into one sustained note, seconds at `score.tempo`. `ScorePlayer` schedules them on a synth from `createSynthForInstrument` connected to the shared AudioContext's destination, with the GM samples preloaded before start. Stop calls `stopAll`.

## Key files

| Area | File |
|---|---|
| Types | `src/types/scoreClip.ts` |
| Model and engine | `src/services/score/` |
| Rendering, hit testing, fonts | `src/services/score/render/` |
| Window, toolbar, controllers, player | `src/components/scoreEditor/` |
| Clip actions | `src/stores/timeline/midiClipSlice.ts` |
| Track menu | `src/components/timeline/utils/trackContextMenu.ts` |
| Clip drawing | `src/components/timeline/hooks/useMidiClipDraw.ts` |

## Contracts and invariants

- `scoreData` goes through every persistence path like `midiData`: in-memory serialize and load, project save and load, copy and paste (deep-cloned) and history. Score clips are inline-data clips, so undo and redo restore notation without scheduling a media reload.
- The host history is the only undo: **Ctrl+Z** works in the popup and the main window alike.
- Renderers expect full measures; writers repair gaps (`repairAllMeasureGaps`) before committing.
- Splitting a score clip copies `scoreData` onto both halves.
- Timeline transport and export do not play score clips; only `ScorePlayer` in the popup does. Score tempo is `score.tempo`, not the timeline [tempo map](./Tempo-Internals.md).
- **Fonts.** VexFlow 5 registers its music fonts (Bravura, Academico) on the main document's `FontFaceSet` at import. `scoreFonts.ts` copies them into the popup document and waits for them before the first render; without it the popup draws empty boxes.
- **Bundle.** VexFlow is its own lazy chunk (`manualChunks` in `vite.config.ts` and a dynamic import in the boot), so the main bundle does not carry the notation stack.
- **Kernel boundary.** The pinned v1 kernel fingerprint contract knows only `audio | midi | video` tracks. Score tracks are filtered out before fingerprinting (`isPublicTimelineFingerprintTrackTypeV1`), so score tracks leave a timeline's digest unchanged; the contract constants stay untouched. The FlashBoard agent's timeline view leaves score tracks out as well.

## Tests

| Area | Tests |
|---|---|
| Model, fractions, spelling | `tests/unit/scoreModel.test.ts`, `tests/unit/scoreFraction.test.ts`, `tests/unit/scorePitchSpelling.test.ts`, `tests/unit/scoreMusicUtils.test.ts` |
| Entry and editing | `tests/unit/scoreNoteEntryCoordinator.test.ts`, `tests/unit/scoreMouseEntry.test.ts`, `tests/unit/scoreEditorEngine.test.ts`, `tests/unit/scoreCollisionDetector.test.ts` |
| Rendering | `tests/unit/scoreRenderer.test.ts` |
| Editor state | `tests/unit/scoreEditorObservableState.test.ts` |
| Playback events | `tests/unit/scoreToEvents.test.ts` |
| Persistence, clipboard | `tests/unit/scoreDataPersistence.test.ts`, `tests/unit/scoreClipClipboard.test.ts` |
| Phone rest entry | `tests/unit/phoneScoreRestEntry.test.ts` |

## Debugging

- **Nothing opens on double-click:** the browser blocked the pop-up; `ScoreEditorBoot` logs it.
- `Logger.enable('ScoreEditor,ScoreEditorBoot')` logs the popup's load, measure count and whether the clip had notation.
- **Empty boxes instead of notes** in the popup: the fonts were not copied into the popup document (`scoreFonts.ts`).
- **A note does not respond to clicks:** check that its `<g class="vf-stavenote">` carries `vf-<slotId>`; the hit tester reads those ids.
