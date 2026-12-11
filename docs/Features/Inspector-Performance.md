# Inspector performance

For developers and agents. User docs: [Nodes](./Node-Workspace.md) and the effect pages in the [Effect catalog](./effects/index.md).

How effect and node controls stay responsive while a value is dragged: the control paints its own draft at input rate, the store takes one value per frame, the timeline stages those values as a gesture preview, and the clip is encoded and saved once, at release, as one undo step. Image-effect inspectors prepare their graph metadata in a worker, once per graph revision.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 240" role="img" aria-labelledby="ip-diagram-title">
<title id="ip-diagram-title">Pointer samples update a local draft, one value per frame reaches the store and is staged as a gesture preview; at release the last value is flushed and saved as one revision. Graph revisions go to the inspector graph worker, which returns metadata to the inspector</title>
<defs><marker id="ip-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="120" height="56" rx="4"/>
<text x="22" y="44">Pointer</text><text x="22" y="62">samples</text>
<rect class="docs-diagram-clip" x="155" y="20" width="120" height="56" rx="4"/>
<text x="167" y="44">Local draft</text><text x="167" y="62">(paints now)</text>
<rect class="docs-diagram-clip" x="300" y="20" width="120" height="56" rx="4"/>
<text x="312" y="44">One value</text><text x="312" y="62">per frame</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="445" y="20" width="120" height="56" rx="4"/>
<text x="457" y="44">Gesture</text><text x="457" y="62">preview</text>
<rect class="docs-diagram-clip" x="590" y="20" width="120" height="56" rx="4"/>
<text x="600" y="44">Release: one</text><text x="600" y="62">revision, undo</text>
<rect class="docs-diagram-clip" x="10" y="160" width="160" height="56" rx="4"/>
<text x="22" y="184">Graph revision</text><text x="22" y="202">(structure)</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="220" y="160" width="200" height="56" rx="4"/>
<text x="232" y="184">Inspector graph</text><text x="232" y="202">worker</text>
<rect class="docs-diagram-clip" x="470" y="160" width="200" height="56" rx="4"/>
<text x="482" y="184">Inspector</text><text x="482" y="202">metadata</text>
<path d="M130 48 L153 48" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
<path d="M275 48 L298 48" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
<path d="M420 48 L443 48" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
<path d="M565 48 L588 48" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
<path d="M170 188 L218 188" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
<path d="M420 188 L468 188" stroke="currentColor" fill="none" marker-end="url(#ip-arrow)"/>
</svg>
<figcaption>Top: a drag. Bottom: graph metadata, prepared once per revision off the main thread.</figcaption>
</figure>

- **DOM on the main thread.** Controls, pointer handling and React stay on the main thread; only graph preparation runs in a worker. Rendering and project or history serialization are not moved: the default render host is the main host with WebGPU effect execution.
- **Drag path.** A number field or slider shows the dragged value at once (local draft) and writes it to the store at most once per animation frame. Each written sample is staged as a live gesture preview (`TimelineGesturePreview`) instead of a full clip encode. At release the last value is flushed synchronously, then the clip is encoded, saved as one revision and mirrored into the composition once, and the undo transaction closes. Typing and resets are written immediately.
- **Graph path.** Image-effect inspectors send each authored graph revision to a shared module worker, which normalizes it, recognizes node groups (`recognizeOperatorCompositions`) and expands them. Ordinary parameter values and playback reuse that result. Inspector metadata needs no shader compilation; renderer validation and compilation are unchanged. Non-image graph families keep their own preparation.

## Key files

| File | Role |
|---|---|
| `src/components/common/useFrameCoalescedNumberChange.ts` | One value per frame, final flush |
| `src/components/common/EditableDraggableNumber.tsx` | Number field with draft |
| `src/components/common/usePairedDragDraft.ts` | Draft shared by a slider and its number field |
| `src/components/panels/properties/resolveInspector/ResolveInspectorNumberRow.tsx` | Shared number row |
| `src/components/panels/properties/resolveInspector/useInspectorHistoryBatch.ts` | Opens a transaction only when none owns the gesture |
| `src/services/project/repository/transaction/TimelineGesturePreview.ts` | Staged gesture values |
| `src/services/project/repository/transaction/editorMutationRuntime.ts` | Gesture flush, logs (`EditorMutation`) |
| `src/services/project/repository/transaction/editorCompositionNavigation.ts`, `editorCompositionRollback.ts` | Flush before a switch, segments, cancel |
| `src/components/panels/nodes/workspace/useInspectorEffectGraph.ts` | Inspector side: graph-identity key, subscription, non-image path |
| `src/services/operators/inspectorGraphClient.ts` | Queue singleton, worker setup |
| `src/services/operators/inspectorGraphQueue.ts` | Revision queue and retention |
| `src/workers/inspectorGraphWorker.ts` | Graph preparation worker |
| `src/components/panels/properties/transformTab/useTransformMediaSizes.ts` | Size selectors of the Transform tab |

## Contracts and invariants

### Drags and undo

- Pointer drags coalesce to one value per animation frame, with a synchronous final flush before the undo transaction closes. A drag is one undo step.
- Shared inspector number rows open a transaction only when no enclosing transaction already owns the gesture.
- At release the last value is written first; then the control follows the store again, so a clamp shows at that moment.
- A slider and the number field beside it share one draft (`usePairedDragDraft`), so both paint the same sample in the same frame.
- Store-session keys such as `timelineRevision` may ride along with a staged write. `invalidateCache` keeps the `clips` and `videoBakeRegions` arrays when nothing is baked and writes cache fields in their own update.
- A write that cannot be staged turns the preview off for the rest of that drag and logs the reason once: "Gesture preview off for the rest of this drag (…); later samples encode the whole clip".

### Composition switches during a gesture

A gesture preview lives in the timeline store of one composition. A phone sheet keeps its gesture open for the whole sheet session, so a composition switch can happen inside it.

- Before navigation swaps the store, every open preview of the visible composition is written into its gesture's transaction (`flushEditorGesturePreviews`, logged at INFO). Release then saves what the user saw; a cancel after the switch saves nothing.
- A cancel does not write the other composition's values into the visible store; it restores that composition's `timelineData`. The gesture records its writes to each composition as segments, and a new segment starts when another transaction committed to that composition in between. A cancel takes segments back newest first, per clip and field, so an edit committed outside the sheet between two samples stays.
- After the flush, samples in the composition switched to still use the preview path. Back in a composition the gesture already wrote in full, samples are encoded in full (logged once: "the gesture already wrote composition …"). A cancel or release after A → B → A works on the rebuilt store.
- A preview whose store was replaced without this flush, as by a project activation, is dropped with a warning on release and an INFO line on cancel, because its composition still holds the values from before the gesture. Commit and cancel never throw in either case.

### Graph metadata worker

- One worker job runs at a time. Pending revisions nobody subscribes to any more are removed, a late answer stays attached to the revision it was computed for, and the queue holds at most 32 revisions: when it is full, revisions without listeners that are not active are evicted first.
- Worker errors are shown in the inspector; they never fall back to expensive synchronous work there.
- The section bypass reads its effect's graph from a cache keyed by graph identity, so a parameter change does not re-run group recognition.
- An effect's pause reason is read from its stored graph object, without serializing the graph.

### Bindings versus structural edits

- Exposed numeric node bindings take the normal property and keyframe update path; they do not clone and revalidate the whole graph. Graph-local constants and connections are structural and are validated.
- Slit Scan's numeric geometry programs reuse their instruction plans when only uniform values change; a change that affects resources, or a new graph revision, compiles a new plan.

### Narrow subscriptions

- The media bin, the Properties panel, the Transform and Effects tabs and the effect catalog select their clip, effect or derived keys, not the whole clip list, and skip playhead ticks when nothing is keyframed.
- The Properties panel also follows the parent chain of a parented clip (each ancestor, its keyframes and the composition size), because the shown transform is composed with it.
- The memoised Transform tab subscribes to the active composition's pixel size, the clip's media-file size and the nested composition's size, one number per selector (`useTransformMediaSizes`). It follows a resolution change, a composition switch, arriving metadata or proxy, and a source swap; a mirror write of the composition list does not re-render it.
- `App` (`useClipPanelSync`, `useLiveInputFeedbackCoordinator`), every `DockTabPane` and a closed `MulticamDialog` do not re-render per sample.

## Tests

| Test | Covers |
|---|---|
| `frameCoalescedNumberChange.test.tsx`, `numericControlDragDraft.test.tsx` | Coalescing, drafts, final flush |
| `inspectorDragGesturePreview.test.ts`, `repositoryGesturePreview.test.ts` | Staging and one revision per gesture |
| `gesturePreviewCompositionSwitch.test.ts` | Switches, segments, cancel |
| `inspectorGraphQueue.test.ts` | Worker queue and retention |
| `transformTabDerivedSizes.test.tsx` | Transform tab selectors |

The unit tests are in `tests/unit/`. `tests/manual/inspector-graph-worker.html` checks real worker output, metadata parity, revision reuse and event-loop responsiveness while a job runs.

### Drag latency

`tests/playwright/performance/inspector-latency.spec.ts` (`@module:performance-stress`, gate `draft`) drags with a 125 Hz mouse in five cases: Position X and the Rotation slider on a plain clip, and Position X, the Rotation slider and the Gaussian Blur radius on a clip with Brightness, Gaussian Blur and Glow.

- **Deterministic checks:** every sample accepted by `stage()`, no rejection warning, exactly one revision, no composition-mirror write during the drag and one at release, at most 10 ms of store work per sample, the saved value shown after release, the preview pixels at that value, and one undo back to the start value.
- **Timing:** frame rate, input to control paint and input to preview paint (matched from preview pixels against reference renders) are measured against default budgets with about 1.5 to 2× headroom (plain clip 25 fps, 25 ms to the control, 160 ms to the preview; three effects 20 fps, 30 ms, 180 ms). A miss is a `perf-soft` annotation by default, because a loaded host halves the frame rate while every counter holds. `MASTERSELECTS_INSPECTOR_PERF=budget` fails a missed budget (quiet, dedicated host); `strict` fails against the owner targets: plain clip 50 fps, 20 ms to the control, 45 ms to the preview; three effects 40 fps, 25 ms, 60 ms. `MASTERSELECTS_INSPECTOR_PERF_RESULTS=<file>` appends every case as a JSON line.

```text
MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=<free port> \
  npx playwright test tests/playwright/performance/inspector-latency.spec.ts
```

Four of the five cases measured on the Linux desktop (dev server, headless, quiet host); store work is about 0.4 ms per sample in every case:

| Case | fps | Control p50 | Preview p50 |
|---|---|---|---|
| Plain clip, Position X | 38 | 10 ms | 93 ms |
| Plain clip, Rotation slider | 42 | 8 ms | 70 ms |
| Three effects, Position X | 41 | 10 ms | 72 ms |
| Three effects, Blur slider | 36 | 12 ms | 75 ms |

The strict targets are not met. Where the time goes: the preview is committed one frame after the input flush; Linux presents the preview through a JavaScript pixel copy (`SoftwareOutputCanvas`); release and typed Enter hitch on effect clips; and `Preview`, `Timeline` and the Properties panel re-render per sample (about 3.4 React commits per sample, p95 about 240 components per commit). `Preview` needs the live clip for its edit overlays, which waits for a split of that component.

## Debugging

- `Logger.enable('EditorMutation')` shows the gesture logs below.
- "Gesture preview off for the rest of this drag (…)" names why a drag fell back to full clip encodes; a structural write logs it at INFO, anything else as a warning.
- "… during an open gesture: its live preview of composition … was written into the gesture" (INFO) marks a composition switch that was flushed correctly; "was replaced by a composition switch before it was saved" marks one that was not.
- A slow drag on an effect clip with an image graph: check that the inspector is not waiting on the graph worker for every value. Values should reuse the prepared revision; only structural edits send a new one.
- Run the latency journey with `MASTERSELECTS_INSPECTOR_PERF_RESULTS` to compare a change case by case.
