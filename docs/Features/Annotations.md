# Annotations

Annotations are timed notes: "light cue late here", "replace this take", "music starts". They belong to a moment of a composition, a clip or a source video, and never show in the Preview or in an export.

<!-- picture pending: kind=editor-shot; shows=the timeline with two annotation bars above the ruler and the Annotations panel beside it with the composer and two notes, one of them highlighted under the playhead; callouts=1 Add annotation, 2 Use playhead, 3 Selected clip, 4 Notes; state=a short rehearsal edit open, Annotations panel docked next to the timeline, two composition notes at 0:04 and 0:12, playhead on the second; caption=1 — Add annotation. 2 — Use playhead. 3 — Selected clip: the note moves with the clip. 4 — Notes of this composition. -->

## Try it

1. Open the **Annotations** panel: **View** → **Panels**, or the **+** at the end of any tab bar, group **Editing**.
2. Move the playhead to the moment you want to mark and click **Use playhead**.
3. Type the note and click **Add annotation**. It covers two seconds from the playhead.
4. A bar appears above the timeline ruler. Drag it to move the note, drag its ends to change its length.

**Tip:** right-click the ruler and choose **Add Annotation** to mark a moment without the panel.

## Options

### The Annotations panel

The panel shows the notes of what is open: the video in the Source Monitor if there is one, otherwise the active composition. Its name and the current time stand at the top.

**Composition** and **Selected clip** – where a new note belongs. A composition note stays at its time. A clip note moves when you move the clip; select the clip on the timeline first.

**Start** and **End** – the time span of the note, as minutes and seconds (`1:04.50`) or plain seconds (`64.5`).

**Use playhead** – sets **Start** to the playhead and **End** two seconds later.

**Add annotation** – saves the note.

**Notes** – the list, sorted by time. Click a note to jump to its start, in the timeline or in the Source Monitor. The note under the playhead is highlighted. **Delete annotation**, the small x, removes a note. **In document** opens the passage of the [Notebook](./Documents.md) that refers to the note; drag a note onto the Notebook text to make such a link.

**Comments** – when the project is shared for review, the comments of the people you work with appear above the notes ([Watching and commenting](./Collaboration-Protocol.md#watching-and-commenting)).

### Bars on the ruler

Every note of the composition shows as a bar above the ruler. Hover it to read the text.

**Move and trim** – drag the bar to move the note, drag its start or end to change its length. Notes snap to whole frames and stay inside the composition, or inside their clip.

**Read** – double-click a bar to read the whole text; **Escape** closes it.

**Keyboard** – **Tab** to a bar or one of its ends. The arrow keys move it by one frame, **Shift** + arrow by ten. **Enter** or **Space** opens the text.

**Add Annotation** – right-click on the ruler. The editor asks for the text in a small browser dialog; the note covers two seconds from where you clicked.

**Link Annotation to Clip** – right-click a bar. The note now moves with the clip under that time. When several clips lie there, click the one you mean; **Escape** cancels.

**Convert to Composition Annotation** – right-click a clip note to fix it to its current time again.

**Annotation Bars** – in the timeline's **View** menu, shows or hides the bars.

## Limits

- Notes on a source video show only in the list; the Source Monitor draws no bars.
- The text of a note cannot be edited after it is saved; delete it and add a new one.
- The Annotations panel is in none of the ready-made layouts; open it as above.
- Whether the bars show is not saved with the project.

## Technical details

Notes are `SourceAnnotation` objects (`src/types/sourceAnnotation.ts`: `id`, `text`, `startTime`, `endTime`, `createdAt`, optional `scope` `composition` or `clip`, `clipId`). Clip notes store times relative to the clip start. Composition notes are saved as `ProjectComposition.annotations` and change through `updateComposition`, so they are part of undo; source notes as `ProjectMediaFile.sourceAnnotations`. The bar visibility lives in `src/stores/annotationStore.ts`.

Files: `src/components/panels/annotations/AnnotationsPanel.tsx`, `src/components/timeline/hooks/useRulerAnnotations.ts` (projection, drag, nudge, create, link, reader), `src/components/timeline/components/RulerAnnotationBars.tsx` and `RulerAnnotationPortals.tsx`, `src/components/timeline/TimelineRulerActionMenu.tsx`.
