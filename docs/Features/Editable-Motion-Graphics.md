[Back to Index](./README.md)

# Editable Motion Graphics

MasterSelects can turn a focused FlashBoard request for an animated lower
third into normal timeline content instead of rendering an overlay video.
The result remains editable: text stays as text clips, backgrounds stay as
native Motion shapes, and entrance/exit animation stays in the clip keyframes.

## Current workflow

A request such as:

> At 00:15, create a two-line lower third for Leonie Berger / Production
> Manager. Fly it in from the right with a short overshoot, keep it readable,
> then fade it out.

goes through the Direct workflow of the editor chat, whichever model (Fast, Medium or
Slow) is selected. The agent composes the registered title, Motion, keyframe and review
tools, such as `createEditableTitleStack`, `manageEditableHook` and `refineEditableHook`.

The editor also publishes four operations for such a graphic. Only the kernel Normal Path uses them (in production: **Auto** on the Chat screen); Direct calls `manageEditableHook` and `refineEditableHook` itself.

1. `timeline.hook.preview.v1` reads the revision-bound timeline preflight.
2. `timeline.hook.commit.v1` creates the complete editable graphic.
3. `timeline.hook.refine.commit.v1` changes an existing graphic.
4. `timeline.visual.capture-grid.v1` captures ordered review moments as one grid.

The editor revalidates and executes every public operation.

## Native timeline result

A two-line lower third creates four linked visual clips under one stable
`hookId`, inside a new nested composition; the timeline gets one composition clip:

- two native text clips;
- two native Motion backplate clips; and
- position/opacity keyframes on all four clips.

The motion request supports directional entrance and exit phases, easing,
duration, travel distance, and entrance overshoot. A fade phase changes only
opacity. Directional phases animate composition-pixel `position.x` or
`position.y` values, so the stored keyframes remain inspectable and editable
in the normal properties/keyframe UI.

The compiler rejects invalid geometry, colors, non-finite timing, motion
outside the clip duration, and animation that leaves less than 0.5 seconds of
readable hold. When distance is omitted, the editor uses the full composition
width or height so the graphic begins outside the frame.

No video, alpha movie or FFmpeg render is created; the only new Media panel
item is that composition. The user can later change the text, type style, colors, placement,
and animation as ordinary MasterSelects content.

## Transaction and review behavior

The commit participates in the editor's normal transaction/history boundary.
Creating the text, backplates, stable identities, and every keyframe is one
user-facing undo unit. When the hook is created through the AI tool path, a
failure inside that history batch is rolled back to the pre-commit snapshot;
the handler itself does not compensate partial writes, so callers outside the
tool batch (direct handler use) must undo themselves.

Temporal review matters because a single still cannot prove an entrance
or exit. On the Normal Path the capture grid shows several timeline times from the actual editor
renderer in one picture, so the agent can inspect the result and refine it. Direct may
check with `getFramesAtTimes`, but nothing enforces it.

## Current boundary and next work

This is the first functional vertical slice of the larger native production
compiler. `timeline.hook.preview.v1` is currently a revision-bound preflight,
not a shadow-rendered preview of the proposed layers. Therefore the
visual review happens after the atomic commit.

The next architecture work is a truthful non-mutating preview executor with a
digest-bound preview token, followed by commit of the exact reviewed program.
The durable multi-stage Production workflow (research, creative direction,
planning, assembly, graphics, finishing, review) is also still separate work.

## Verification

The feature is covered by focused tests for:

- invalid timing and readable-hold rejection;
- native position/opacity keyframe authoring;
- public operation-contract digest parity; and
- one-step undo of the complete editor result.

## Relevant source

- `src/services/aiTools/handlers/editableHook.ts` (create/update/refine handlers)
- `src/services/aiTools/handlers/editableHookParsing.ts` (request schemas and parsing)
- `src/services/aiTools/handlers/editableHookMotion.ts` (entrance/exit keyframe authoring)
- `src/services/aiTools/handlers/editableHookSubcomposition.ts` (named subcomposition wrapper)
- `src/services/timelineSubcomposition.ts` (`createSubcompositionFromClipIds`)
- `src/services/aiTools/definitions/text.ts`
- `src/services/kernelClient/wp1Spike/publicOperationContracts.ts`


## Tracked terrain graphics

Terrain sequences can be authored as ordinary text, Motion path shapes and nested timeline compositions. Footprint silhouettes, tread, L/R labels, analysis cards and connectors remain editable using the existing tools. Shared tracking bindings project their content onto the retained terrain mesh. Candidate analysis uses staggered starts and durations, rejection states and lock timing; generated timing is represented by clips and keyframes rather than an opaque full-video overlay.

Implementation: `nativeFootprintDesign.ts`, `nativeTerrainGraphics.ts`, `nativeTerrainSchedule.ts`, and `editableTerrainSequence.ts` under `src/services/planarTracking/`. Legacy shader HUDs remain supported.
