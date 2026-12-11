# Transition compositions internals

For developers and agents. User docs: [Transition Compositions](./Transition-Compositions.md), [Dissolve transitions](./Transitions-Dissolve.md).

## Architecture

A timeline transition is rendered as a linked nested composition (`sourceLayout: mapped-v3`) that keeps the source clips' real timing.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Transition composition flow: the transition definition and params form a template key, the compiler materializes a mapped-v3 composition with full-duration source clips and generated layers, each source resolves through TransitionSourceMap v2, and preview, runtime and export render the nested composition">
<rect class="docs-diagram-clip" x="10" y="40" width="150" height="60" rx="6"/>
<text x="85" y="66" text-anchor="middle">definition</text>
<text x="85" y="86" text-anchor="middle">+ template key</text>
<rect class="docs-diagram-clip--alt" x="190" y="40" width="170" height="60" rx="6"/>
<text x="275" y="66" text-anchor="middle">mapped-v3</text>
<text x="275" y="86" text-anchor="middle">composition</text>
<rect class="docs-diagram-clip" x="390" y="40" width="160" height="60" rx="6"/>
<text x="470" y="66" text-anchor="middle">TransitionSourceMap</text>
<text x="470" y="86" text-anchor="middle">v2, three times</text>
<rect class="docs-diagram-clip" x="580" y="40" width="170" height="60" rx="6"/>
<text x="665" y="66" text-anchor="middle">preview · runtime</text>
<text x="665" y="86" text-anchor="middle">· export</text>
<path d="M160 70 H186 M360 70 H386 M550 70 H576" stroke="currentColor" stroke-width="1.5" fill="none"/>
<text x="380" y="132" text-anchor="middle" class="docs-diagram-muted">built transiently until the transition is opened or saved</text>
</svg>
<figcaption>From a transition definition to the rendered nested composition.</figcaption>
</figure>

### Mapped-v3 source layout

A mapped-v3 composition normally has one full-duration outgoing source clip and one full-duration incoming source clip. Both span the complete transition composition; they are not split into coverage segments at the cut. Multi-panel templates replace either source with full-duration, editable panel slices; generated overlays may add further layers.

Each source uses `TransitionSourceMap` v2, which keeps three time domains separate:

- source media time for decoding;
- original parent-clip animation time for the user's transforms, effects, masks, speed curves, reverse playback, holds and keyframes;
- composition-local recipe time for generated transition animation.

The mapped animation combines the original and generated edits without reinterpreting the source. Invalid v2 data fails closed: the affected layer is omitted and stale mask texture state is removed rather than inventing a time or animation.

### Transition templates

There are 75 active runtime transitions. The generic compiler materializes recipe-backed transitions; Light Leak uses its dedicated mapped builder for outgoing, masked incoming and light-streak layers, while Datamosh can replace its clean incoming-frame fallback with a baked codec artifact. Planned definitions (`capability: 'planned'`, `src/transitions/planned.ts`) are registered for metadata only and are never runtime-enabled.

The generic compiler is `templateVersion` 4; Light Leak is `templateVersion` 3. These are recipe-template revisions, not the `sourceLayout: mapped-v3` format name. The template key also carries a revision: the shared materializer revision (1: recipe and Light Leak opacity keyframes scale the clip's own opacity) and a transition's own `recipeRevision` (Crossfade: 1). When only the revision differs, the stored composition is upgraded in place: its generated keyframes (ids `<clipId>:kf:…`), generated effects, masks, blend windows and `transitionRender` are rebuilt, while clips, keyframes, effects, masks and grades added inside it are kept. A generated keyframe, effect or mask the user edited (time, easing, handles, value or params differ from the template) is kept as edited; the upgrade logs a warning naming those items. A changed parameter that affects the picture, transition type or template version still rebuilds the composition from the template and logs a warning when that replaces changes made inside it (the source clip's own effects and masks do not count). Sound-only parameters (`affectsPicture: false`: Include audio, Audio curve) are not part of the template key.

Recipes materialize normal editable layers: opacity, transforms, effects, masks, overlays and blend windows. Recipe and Light Leak opacity is scaled by the clip's own opacity, so a clip at 50 % stays at 50 % through and after the transition; a clip at static opacity 0 that its own keyframes make visible is scaled by 1 instead, so it still fades (`getTransitionOpacityReference`). Procedural, pattern and clock masks retain semantic `transitionRender.progress` state instead of being flattened. Cross and star reveals use distinct mask shapes. Scene-3D transitions materialize 3D layers, and recipe rotations are converted into the timeline's degree domain. Blend changes are resolved in composition-local, half-open windows.

### Runtime parity

Preview, live runtime, paused-frame sync, mask-texture updates and export all resolve the same source map and mapped animation. Before a transition has been opened or saved as a composition, preview and export build that same mapped-v3 scene transiently; no project state is created just to render it. Holds stay on their mapped frame; reverse or variable-speed source playback keeps its signed timing. The nested transition composition is the transition rendered by the parent timeline. Its texture holds premultiplied colour, so the transition layer is composited as a premultiplied source (`premultipliedAlpha`); partly transparent pixels are not darkened a second time over lower tracks. When the clips use blend modes, the composition is drawn as several transition layers (one per blend part, top first; ids `…_transition_comp_<index>_<transitionId>` and `…_part<n>`), each with its own mode; every render path pushes all of them.

Dynamic nested video sources are recollected within a timeline frame instead of reusing a same-time nested texture, so a late decoded source frame updates the mapped composite without a separate transition renderer.

### Datamosh codec bake

Datamosh is a codec-domain transition rather than a shader approximation. Its Properties section renders the outgoing and incoming participants, encodes an MPEG-4 Part 2 stream, removes the junction I-frame, and imports the resulting H.264/MP4 playback artifact into a project-backed `Datamosh` media folder.

The bake runs at the composition's resolution. Only a length that does not fit in memory at that size scales down (about 3 GB of raw frames, so 4K for longer than about 3 seconds at 30 fps), and the status line then names both sizes. **Data Rate** (`bitrateMbps`, 0.25–20, default 8) shapes the MPEG-4 mosh only: lower is rougher. The playback artifact gets its own bitrate from its pixels, so it does not compress the result a second time. Older bakes made with the previous bitrate rule are marked for a rebake. The transition stores only the imported media ID and bounded bake metadata. Preview, nested composition playback and export then use that seekable artifact in real time.

Changing transition duration or data rate marks the artifact stale, says so in the status line, and exposes **Rebake Datamosh**. Until a current artifact exists, the transition fails safely to the incoming frame. Export preparation resolves baked media through the normal runtime registry and does not repeat the destructive codec operation during final delivery.

## Key files

| File | Role |
|---|---|
| `src/services/timeline/transitionCompositionService.ts` | create, open, upgrade |
| `src/services/timeline/transitionCompositionRecipeTemplate.ts` | generic recipe compiler |
| `src/services/timeline/transitionCompositionLightLeakTemplate.ts` | Light Leak builder |
| `src/services/timeline/transitionSourceMap.ts` | source map v2 |
| `src/services/timeline/transitionCompositionReuse.ts` | in-place upgrades, kept edits |
| `src/services/timeline/transitionTemplateParamsKey.ts` | template key |
| `src/services/compositionRender/transitionMappedAnimation.ts` | mapped animation |
| `src/services/layerBuilder/layerBuilderTransitionComposition.ts` | layer building, blend parts |
| `src/services/datamosh/` | codec encoder and bake |
| `src/components/timeline/hooks/useTransitionCompositionOpen.ts` | double-click open |

## Contracts and invariants

- Source clips are full-duration on both sides; coverage is never split at the cut.
- Invalid source maps omit the layer; they never invent time or animation.
- Generated keyframe ids are `<clipId>:kf:…`; user-added content inside a composition survives revision upgrades.
- Sound-only parameters (`affectsPicture: false`) never rebuild the composition.
- Known limit: the compositor's Normal path keeps the larger alpha of two layers instead of Porter-Duff `a + b·(1−a)`, so where two partly transparent layers overlap inside a transition the colour comes out slightly too bright; one partly transparent layer per pixel, and the Crossfade's own `plus`, are exact.
- Planned transition options in the Transition tab's Dissolve grid (Smooth, Flow, Luma) are enabled buttons, but `updateTransitionType` (`TransitionTab.tsx`) accepts only runtime-enabled definitions, so a click does nothing and says nothing. The Pattern grid disables its planned buttons instead.
- Upgrade warnings about kept or replaced edits are console logs only (`TransitionCompositionReuse`).
- Opening a legacy (pre-mapped) transition composition asks with `window.confirm` whether to upgrade; Cancel opens the legacy composition unchanged.
- Datamosh: default duration 2 s (0.2–8), placement `start-at-cut`.

## Tests

- `tests/unit/transitionCompositionService.test.ts`, `tests/unit/transitionCompositionMaintenance.test.ts`, `tests/unit/transitionCompositionMigration.test.ts` – creation, upgrades, kept edits.
- `tests/unit/transitionSourceMap.test.ts`, `tests/unit/transitionSourceMapRuntime.test.ts`, `tests/unit/transitionSourceMapExport.test.ts` – source maps in every path.
- `tests/unit/transitionMappedAnimation.test.ts` – mapped animation.
- `tests/unit/transitionCompositionBlendParts.test.ts` – blend parts.
- `tests/unit/prepareTransitionCompositionsForExport.test.ts`, `tests/unit/parallelDecodeMappedPrefetch.test.ts` – export and decode.
- `tests/unit/datamoshTransitionComposition.test.ts`, `tests/unit/datamoshBakeResolution.test.ts`, `tests/unit/mpeg4Datamosh.test.ts`, `tests/unit/codecDatamoshEncoder.test.ts`, `tests/unit/nestedDatamoshPreview.test.ts` – Datamosh.

## Debugging

- Mapped-v3 compositions normally show one full-duration source clip per side; multi-panel templates show full-duration panel slices instead, and generated layers remain separately editable.
- Mapped continuity keeps the source owners alive across the transition instead of handing off between segments. For a playback investigation, reload, wait 5 seconds, then use `getStats`, `getStatsHistory` and `getPlaybackTrace` around the transition.
- `Logger.enable('TransitionCompositionReuse,CodecDatamosh')` shows upgrade warnings (kept or replaced edits) and the codec bake.
