# Annotations

Annotations are timed notes: "light cue late here", "replace this take", "music starts". They belong to a moment of a composition, a clip or a source video, and never show in the Preview or in an export.

## Try it

1. Open the **Annotations** panel: **View** → **Panels**, or the **+** at the end of a tab bar (not the one with the Timeline), group **Editing**.
2. Move the playhead to the moment you want to mark and click **Use playhead**.
3. Type the note and click **Add annotation**. It covers two seconds from the playhead.
4. A bar appears at the top of the timeline ruler. Drag it to move the note, drag its ends to change its length.

**Tip:** right-click the ruler and choose **Add Annotation** to mark a moment without the panel.

## Options

### The Annotations panel

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Annotations panel with the composer and two notes, Light cue late here and Music starts, the second highlighted under the playhead; the same two notes show as bars at the top of the timeline ruler.](./assets/annotations/annotations-panel.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 699" aria-hidden="true" focusable="false">
<defs><marker id="annotations-panel-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M967 402 L967 318" marker-end="url(#annotations-panel-arrow)" />
<circle class="docs-shot-number" cx="967" cy="402" r="18" /><text x="967" y="402" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M787 308 L871 308" marker-end="url(#annotations-panel-arrow)" />
<circle class="docs-shot-number" cx="787" cy="308" r="18" /><text x="787" y="308" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M900 101 L900 185" marker-end="url(#annotations-panel-arrow)" />
<circle class="docs-shot-number" cx="900" cy="101" r="18" /><text x="900" y="101" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M499 403 L583 403" marker-end="url(#annotations-panel-arrow)" />
<circle class="docs-shot-number" cx="499" cy="403" r="18" /><text x="499" y="403" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Add annotation. 2 — Use playhead. 3 — Selected clip: the note moves with the clip. 4 — Notes of this composition.</figcaption>
</figure>

The panel shows the notes of what is open: the video in the Source Monitor if there is one, otherwise the active composition. Its name and the current time stand at the top.

**Composition** and **Selected clip** – where a new note belongs, default **Composition**. A composition note stays at its time. A clip note moves when you move the clip; **Selected clip** is greyed until you select a clip on the timeline.

**Start** and **End** – the time span of the note, as minutes and seconds (`1:04.50`) or plain seconds (`64.5`). Values stay inside the composition or the selected clip; an unreadable value uses the playhead.

**Use playhead** – sets **Start** to the playhead and **End** two seconds later.

**Add annotation** – saves the note.

**Notes** – the list, sorted by time. Click a note to jump to its start, in the timeline or in the Source Monitor. The note under the playhead is highlighted. **Delete annotation**, the small x, removes a note. **In document** opens the passage of the [Notebook](./Documents.md) that refers to the note; with several, a browser dialog asks which. Drag a note onto the Notebook text to make such a link. The Notebook can also make clip notes itself with **Annotate clip**.

**Comments** – above the notes, for review comments on the composition: write, draw, reply, resolve and delete them. They also show as markers on the timeline and work in unshared projects too ([Watching and commenting](./Collaboration-Protocol.md#watching-and-commenting)).

### Bars on the ruler

Every note of the composition shows as a bar at the top of the ruler. Hover it to read the text.

Move and trim: drag the bar to move the note, drag its start or end to change its length. Dragged notes snap to whole frames and stay inside the composition, or inside their clip.

Read: double-click a bar to read the whole text; **Escape** closes it.

Keyboard: **Tab** to a bar or one of its ends. The arrow keys move it by one frame, **Shift** + arrow by ten. **Enter** or **Space** opens the text.

**Add Annotation** – right-click on the ruler. The editor asks for the text in a small browser dialog; the note covers two seconds from where you clicked, or ends at the composition's end when you click near it.

**Link Annotation to Clip** – right-click a bar. The note now moves with the clip under the point you clicked and is shortened to fit it. When several clips lie there, click the one you mean; **Escape** cancels. With no clip there, nothing happens.

**Convert to Composition Annotation** – right-click a clip note to fix it to its current time again.

**Annotation Bars** – in the timeline's **View** menu, shows or hides the bars.

## Limits

- Notes on a source video show only in the list; the Source Monitor draws no bars.
- The text of a note cannot be edited after it is saved; delete it and add a new one.
- The Annotations panel is in none of the ready-made layouts; open it as above.
- **Annotation Bars** switches back on with every reload.
- When its clip is deleted, a clip note disappears from the bars and the list but stays saved; the count under **Notes** still includes it.

## Technical details

Notes are `SourceAnnotation` objects (`src/types/sourceAnnotation.ts`: `id`, `text`, `startTime`, `endTime`, `createdAt`, optional `scope` `composition` or `clip`, `clipId`). Clip notes store times relative to the clip start. Composition notes are saved as `ProjectComposition.annotations` and change through `updateComposition`; source notes are saved as `ProjectMediaFile.sourceAnnotations` and change through `setSourceAnnotations` (`src/services/project/sourceAnnotationCommands.ts`). Both are undoable, one step per edit. The bar visibility lives in `src/stores/annotationStore.ts`.

Files: `src/components/panels/annotations/AnnotationsPanel.tsx`, `src/components/timeline/hooks/useRulerAnnotations.ts` (projection, drag, nudge, create, link, reader), `src/components/timeline/components/RulerAnnotationBars.tsx` and `RulerAnnotationPortals.tsx`, `src/components/timeline/TimelineRulerActionMenu.tsx`, `src/components/preview/SourceMonitor.tsx` (playback reporting and seek requests).
