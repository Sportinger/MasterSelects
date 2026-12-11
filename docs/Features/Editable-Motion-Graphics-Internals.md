# Editable Motion Graphics internals

For developers and agents. User docs: [Editable Motion Graphics](./Editable-Motion-Graphics.md). The building blocks: [Text clips internals](./Text-Clips-Internals.md), [Motion Design internals](./Motion-Design-Internals.md).

## Architecture

A request for an animated title in the editor chat becomes normal timeline content instead of an overlay video. The agent composes the registered editor tools; the editor validates and executes every call. Orchestration and prompting live in the private kernel and are out of scope here ([Kernel client](./Kernel-Client.md)). The chat's Direct workflow exposes every registered tool, these included, with any model class (`src/services/flashboard/FlashBoardDirectCodexTransport.ts`). The Fast V2 progressive catalog deliberately excludes the three compound hook tools (`NON_ATOMIC_EDITOR_TOOL_NAMES` in `src/services/aiTools/editorToolCatalog.ts`); there the kernel composes them from the public operations below.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Editable hook flow: preview reads the timeline, commit creates text rows, Motion backplates and keyframes in one transaction, capture grid renders several review times, refine commit changes the existing hook">
<rect class="docs-diagram-clip" x="10" y="40" width="150" height="60" rx="6"/>
<text x="85" y="66" text-anchor="middle">hook.preview</text>
<text x="85" y="86" text-anchor="middle">revision preflight</text>
<rect class="docs-diagram-clip--alt" x="190" y="40" width="170" height="60" rx="6"/>
<text x="275" y="66" text-anchor="middle">hook.commit</text>
<text x="275" y="86" text-anchor="middle">one transaction</text>
<rect class="docs-diagram-clip" x="390" y="40" width="170" height="60" rx="6"/>
<text x="475" y="66" text-anchor="middle">visual.capture-grid</text>
<text x="475" y="86" text-anchor="middle">≤ 8 review frames</text>
<rect class="docs-diagram-clip" x="590" y="40" width="160" height="60" rx="6"/>
<text x="670" y="66" text-anchor="middle">hook.refine.commit</text>
<text x="670" y="86" text-anchor="middle">same hookId</text>
<path d="M160 70 H186 M360 70 H386 M560 70 H586" stroke="currentColor" stroke-width="1.5" fill="none"/>
<path d="M670 100 V125 H475 V104" stroke="currentColor" stroke-width="1.5" fill="none" stroke-dasharray="4 3"/>
<text x="572" y="140" text-anchor="middle" class="docs-diagram-muted">review again after a refine</text>
</svg>
<figcaption>The public operations of an editable hook, in the order an agent uses them.</figcaption>
</figure>

- **Tools.** `createEditableTitleStack` creates 1–6 rows, each an area-text clip with a matching Motion rectangle backplate, on collision-free video tracks. `manageEditableHook` creates or updates one durable hook (1–4 rows, presets `top-banner`, `stacked-center`, `center-card`, `lower-third`, `bottom-banner`) as a named subcomposition: the parent timeline receives one composition clip. `refineEditableHook` changes typography, colours, backplates and layout of an existing hook.
- **Public operations** (`src/services/kernelClient/wp1Spike/publicOperationContracts.ts`): `timeline.hook.preview.v1` (a revision-bound read of the timeline, `getTimelineState`), `timeline.hook.commit.v1` (`manageEditableHook`), `timeline.hook.refine.commit.v1` (`refineEditableHook`) and `timeline.visual.capture-grid.v1` (`getFramesAtTimes`, read-only, at most 8 frames in one grid image). The editor revalidates every operation. Only the kernel Normal Path uses these operations (in production: **Auto** on the Chat screen), so only there does the capture grid review every result; Direct calls `manageEditableHook` and `refineEditableHook` itself and may check with `getFramesAtTimes`, but nothing enforces it.
- **Identity.** Every clip of a hook carries the stable `hookId` (`hook-…`, metadata in `src/services/aiTools/editableHookIdentity.ts`). The Properties panel shows the **Hook** tab for any text or Motion shape clip that resolves to a hook (`createEditableHookIdSelector` in `src/components/panels/properties/index.tsx`) and opens it on selection. Title stacks carry no `hookId` and get no Hook tab. Legacy hooks whose rows were matched by name are recovered and adopt a durable identity on the next refinement.
- **Motion.** `editableHookMotion.ts` writes entrance and exit phases as composition-pixel `position.x`/`position.y` keyframes (directions `from-left/right/top/bottom`, `to-left/right/top/bottom`) or opacity keyframes (`fade`), with easing `linear`, `ease-in`, `ease-out`, `ease-in-out` or `bezier`, an entrance overshoot and a travel distance. Without a distance, the full composition width or height is used, so the graphic starts outside the frame.
- **Terrain graphics.** Tracked terrain sequences use the same parts: footprint silhouettes, tread, L/R labels, analysis cards and connectors are text, Motion path shapes and nested compositions bound to the retained terrain mesh by shared tracking bindings. Candidate analysis uses staggered starts, rejection states and lock timing as clips and keyframes. Implementation: `nativeFootprintDesign.ts`, `nativeTerrainGraphics.ts`, `nativeTerrainSchedule.ts` and `editableTerrainSequence.ts` in `src/services/planarTracking/`. Legacy shader HUDs remain supported.

## Key files

| File | Role |
|---|---|
| `src/services/aiTools/handlers/editableHook.ts` | create, update, refine handlers |
| `src/services/aiTools/handlers/editableTitleStack.ts` | title stacks |
| `src/services/aiTools/handlers/editableHookParsing.ts` | request schemas and parsing |
| `src/services/aiTools/handlers/editableHookMotion.ts` | entrance and exit keyframes |
| `src/services/aiTools/handlers/editableHookSubcomposition.ts` | named subcomposition wrapper |
| `src/services/timelineSubcomposition.ts` | `createSubcompositionFromClipIds` |
| `src/services/aiTools/editableHookIdentity.ts` | `hookId` metadata |
| `src/services/aiTools/definitions/text.ts` | tool schemas |
| `src/components/panels/properties/HookTab.tsx` | Hook tab |
| `src/services/kernelClient/wp1Spike/publicOperationContracts.ts` | public operation contracts |

## Contracts and invariants

- The result is native content only: text clips, Motion backplates, keyframes and, for `manageEditableHook`, one composition. No video, alpha movie, FFmpeg command or Media Pool item is created.
- The compiler rejects invalid geometry and colours, non-finite timing, motion outside the clip duration and animation that leaves less than 0.5 s of readable hold (`entrance + exit + 0.5 > duration`).
- Font sizes are composition pixels from 8 to 500. Hook text is always centred (`textAlign: center`, `verticalAlign: middle`). An unusable font family falls back to Arial.
- `manageEditableHook` always nests the hook in a subcomposition. Motion can only be authored at creation; an update that passes `motion` is refused.
- One commit is one undo unit: text, backplates, identities and every keyframe. Through the AI tool path, a failure inside the history batch rolls back to the pre-commit snapshot; the handler itself does not compensate partial writes, so a direct caller outside a tool batch must undo itself.
- `timeline.hook.preview.v1` is a revision-bound preflight, not a shadow render of the proposed layers; visual review happens after the commit through the capture grid. A temporal review is required because one still cannot prove an entrance or exit.

## Tests

- `tests/unit/aiToolEditableHook.test.ts` – create, update and refine, timing and readable-hold rejection, native position and opacity keyframes, one-step undo.
- `tests/unit/aiToolEditableTitleStack.test.ts` – title stacks and track allocation.
- `tests/unit/HookTab.test.tsx` – the Hook tab.
- `tests/unit/kernelOperationBoundaryWp1Spike.test.ts` – public operation contracts and digest parity.

## Debugging

- `getTimelineState` and `getClipDetails` show the clips of a hook with their `hookId`.
- `getFramesAtTimes` renders the same review grid the agent sees.
- Incomplete hook (a row's text or backplate deleted by hand): the Hook tab drops that row silently and shows "This hook is incomplete or no longer editable." only when no complete row is left; `manageEditableHook` update and `refineEditableHook` refuse the hook as incomplete. The clips stay ordinary text and shape clips.
- Hook tab controls are disabled when a part sits on a locked track.
