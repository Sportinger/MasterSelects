# Notebook

The Notebook keeps the texts of your project next to the footage: notes, a libretto, an interview transcript or a screenplay. Mark scenes and labels in the text, link passages to media and clips, and drag a passage onto the timeline. Everything is saved with the project.

For timed notes on the timeline itself, use [Annotations](./Annotations.md).

## Try it

1. Click the **+** at the end of any tab bar and choose **Editing → Notebook**.
2. Start typing. The first line names the note.
3. Select a few lines and click **Scene** in the small toolbar above the selection.
4. Click the scene in the list below the text. Give it a name and a place, and pick its footage under **Choose media…**.

## Write

Type straight away; the **+** beside the note picker starts another note. The menu beside the note picker holds **Import**, **Rename note**, **Export text**, **New screenplay** and **Delete note**. A title is optional: an untitled note is named after its first line.

- **Enter** starts a new paragraph, **Shift+Enter** a new line in the same one.
- The format menu turns a paragraph into **Text**, **Heading**, **List**, **Quote**, **Code** or **Table**. **Ctrl+B** and **Ctrl+I** (**⌘** on a Mac) make bold and italic.
- **Search** lights up every match; the arrows jump to the previous and next one.
- **Outline** lists the headings and scenes; click one to jump there.
- **Focus** hides everything but the text, until **Exit focus**.

Typing is undone in short steps with **Ctrl+Z**; **Ctrl+Shift+Z** or **Ctrl+Y** redoes.

## Mark the text

Select a passage. The small toolbar above it offers **Label**, **Scene**, **Comment** and **Link…**; the **Add** menu offers the same and a few more.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Notebook with a libretto: four lines underlined as a scene, the words "the lamps will burn" marked with a label, and one selected line with the small toolbar above it offering B, I, Label, Scene, Comment and Link.](assets/documents/notebook-marks.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 777" aria-hidden="true" focusable="false">
<defs><marker id="notebook-marks-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M573 568 L489 568" marker-end="url(#notebook-marks-arrow)" />
<circle class="docs-shot-number" cx="573" cy="568" r="18" /><text x="573" y="568" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M203 224 L203 194" marker-end="url(#notebook-marks-arrow)" />
<circle class="docs-shot-number" cx="203" cy="224" r="18" /><text x="203" y="224" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — The small toolbar above a selected passage: Label, Scene, Comment and Link…. 2 — Add: the same and a few more.</figcaption>
</figure>

<figure class="docs-shot">

<div class="docs-shot-stage">

![The list below the Notebook text: the scene "Act 1 – Garden" open with name, location, Exterior, time, labels and media, the buttons Change range to selection, Continue outside scene and Remove scene, then the label "cue" with its red colour and the comment.](assets/documents/notebook-details.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 430" aria-hidden="true" focusable="false">
<defs><marker id="notebook-details-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M32 34 L116 34" marker-end="url(#notebook-details-arrow)" />
<circle class="docs-shot-number" cx="32" cy="34" r="18" /><text x="32" y="34" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M356 249 L356 333" marker-end="url(#notebook-details-arrow)" />
<circle class="docs-shot-number" cx="356" cy="249" r="18" /><text x="356" y="249" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M22 384 L106 384" marker-end="url(#notebook-details-arrow)" />
<circle class="docs-shot-number" cx="22" cy="384" r="18" /><text x="22" y="384" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>Below the text: 1 — the scene and its details, 2 — each label with its colour, 3 — the comments.</figcaption>
</figure>

**Label** – a coloured mark with a name, such as "cue" or "light". It does not change the text, and labels may overlap. Change its colour in the list below the text; labels you made before are offered again under **Add**.

**Scene** – a part of the text that belongs together, across paragraphs if needed. Scenes cannot overlap. Click a scene to give it a name, a location, **Interior** or **Exterior**, a time of day, labels and its media. **Change range to selection** moves its edges, **Continue outside scene** lets you write after it, and **Remove scene** removes the mark but keeps the text.

**Comment** – a note on the passage, listed below the text.

**Link…** (**Link media…** under **Add**) – ties the passage to a file of your project. **Link clip**, under **Add** only, ties it to the clip selected on the timeline. Click a link to open the file in the Source monitor or to jump to the clip.

You can also drag **Scene** or **Label** from the **Add** menu onto a passage, or drag a file from the Media panel or an annotation onto the text: the passage that lights up is the one that gets it. **Escape** cancels the drag.

When the text of a mark was deleted, the mark stays and asks to be repaired: select a passage and click **Repair passage**, choose new media, or remove the reference.

## From text to timeline

**Annotate clip** puts the selected passage as an [annotation](./Annotations.md) on the selected clip, linked back to the text. **Drag passage to clip** does the same with the clip you drop it on; the timeline shows which one. One **Ctrl+Z** removes both the annotation and the link.

Drag a media link from the list below the text onto a track to place its media there. If the link covers part of the file, only that part becomes the clip.

<figure class="docs-shot docs-clip">
<video src="assets/documents/clips/passage-to-clip.mp4" poster="assets/documents/clips/passage-to-clip.webp" width="1280" height="978" autoplay muted loop playsinline preload="none" aria-label="Screen recording: in the Notebook a line is selected; the pointer opens the Add menu and drags Drag passage to clip down onto the second clip in the timeline, which lights up, and an annotation with the line appears over the whole clip."></video>
<figcaption>Drag a passage onto a clip: it becomes an annotation on that clip.</figcaption>
</figure>

## Bring texts in and out

**Import** in the Notebook menu, or drop a file onto the Notebook or the Media panel. The Notebook reads PDF, plain text, Markdown, HTML, Fountain, Final Draft (FDX), Word (DOCX), OpenDocument (ODT), RTF, subtitles (SRT, VTT), CSV, JSON and YAML. Every note is also listed under **Notebook** in the Media panel; double-click it to open it.

An imported note has two views: **Write** is your editable copy, **Original** shows the file as it came, with the pages of a PDF. **Source and save details** says where it came from and whether the PDF pages are kept.

If the Notebook cannot tell how a text file is encoded, it asks: choose the encoding (**Western (Windows-1252)**, **Latin-1**, **UTF-16 LE** or **UTF-16 BE**) and click **Retry import**.

**Export text** saves a note as a plain text file, without formatting. Screenplays can also go out as PDF, Fountain and FDX: [Screenplays](./Documents-Screenplay.md).

## Limits

- Files over 40 MB, and texts over eight million characters, are not imported. Nothing is shortened silently.
- The text of a scanned PDF cannot be searched or edited: the Notebook does not read text from pictures. The pages still show under **Original**.
- Some formats keep less of their layout; the Notebook says so after the import.
- A PDF imported in an older version may show **Extracted text only**. Import it again to get its pages back.

## Find your way

| I want to… | Page |
|---|---|
| write a screenplay | [Screenplays](./Documents-Screenplay.md) |
| put timed notes on clips | [Annotations](./Annotations.md) |
| plan a film from a script with AI | [Story Workflow](./Seedance-Preproduction.md) |

## Technical details

Notes are saved with the project as versioned files; an imported original is stored once and reused while only your copy changes. More: [Notebook internals](./Documents-Internals.md).
