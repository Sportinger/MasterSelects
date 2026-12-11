# Screenplays

The Notebook writes screenplays in the usual layout: scene headings, action, character cues and dialogue, on Letter or A4 pages, with locked pages, revisions and export to PDF, Fountain and Final Draft. Start page: [Notebook](./Documents.md).

## Start a screenplay

Choose **New screenplay** in the Notebook menu, or turn the current note into one with **Use screenplay mode** in the same menu (**Use normal writing mode** turns it back). Importing a Fountain or FDX file also gives you a screenplay.

## Write it

Each paragraph is one element: **Scene heading**, **Action**, **Character**, **Dialogue**, **Parenthetical**, **Transition**, **Dual dialogue** or **Page break**. Pick it in the format menu, or let **Enter** choose:

| At the end of… | Enter starts |
|---|---|
| a scene heading | action |
| a character cue, parenthetical or dual dialogue | dialogue |
| a transition or page break | a scene heading |
| an empty dialogue | turns it into action |

**Ctrl+Enter** (**⌘+Enter** on a Mac) starts the next element from anywhere in a paragraph: after dialogue comes the next character. **Shift+Enter** breaks the line inside the element.

## Production layout

**Write** shows the text to edit. **Production layout** shows the printed pages (for an imported screenplay this second view is **Original**, the file as it came); click a line there to edit it in a small field, then **Done**. Speeches that run over a page get (MORE) and (CONT'D), and dual dialogue stands in two columns.

<figure class="docs-shot">

<div class="docs-shot-stage">

![A screenplay in the Notebook's Production layout: the screenplay toolbar with Page size Letter, Lock pages, Lock scenes, Revision and Active revision Blue above a white Letter page with a numbered scene heading, action and a dual dialogue in two columns.](assets/documents/screenplay-production.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 739" aria-hidden="true" focusable="false">
<defs><marker id="screenplay-production-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M952 182 L952 98" marker-end="url(#screenplay-production-arrow)" />
<circle class="docs-shot-number" cx="952" cy="182" r="18" /><text x="952" y="182" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M22 122 L106 122" marker-end="url(#screenplay-production-arrow)" />
<circle class="docs-shot-number" cx="22" cy="122" r="18" /><text x="22" y="122" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M277 219 L277 135" marker-end="url(#screenplay-production-arrow)" />
<circle class="docs-shot-number" cx="277" cy="219" r="18" /><text x="277" y="219" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M444 219 L444 135" marker-end="url(#screenplay-production-arrow)" />
<circle class="docs-shot-number" cx="444" cy="219" r="18" /><text x="444" y="219" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Production layout: the printed pages. 2 — Page size: Letter or A4. 3 — Lock pages: page numbers stay put. 4 — Revision: the changes of a new draft print in colour.</figcaption>
</figure>

**Page size** – **Letter** (the default) or **A4**.

**Lock pages** – fixes the page numbers. Text added before a locked page flows onto new pages with a letter, such as 12A, and the locked page keeps its number.

**Lock scenes** – keeps the current scene numbers. A scene you add by turning a new line into a scene heading does not get a letter such as 1A yet: it takes the number of the next scene, which then loses its number, so one number appears twice. Check the numbers in the Production layout after adding a scene.

**Revision** – starts a new draft with a name you type. **Active revision** chooses the draft you are writing: paragraphs you add while it is active belong to it, and the PDF prints their lines in blue. **None** marks nothing new.

**Production details** – **Title**, **Author** and **Contact** for the title page, and a **Header** and **Footer** on every page.

## Export

**PDF**, **Fountain** and **FDX** in the screenplay toolbar, or **Export PDF**, **Export Fountain** and **Export FDX** in the Notebook menu, save the screenplay. The PDF has the same pages as the production layout.

## Limits

- Fountain files keep their scene headings and numbers, characters (also forced with `@`), parentheticals, dialogue, dual dialogue, page breaks and title page. **Original** shows the Fountain text as it was.
- Final Draft files keep dual dialogue and scene numbers; other Final Draft production data is read as well as possible.
- Normal notes have none of the Enter rules above.

## Technical details

Locked pages remember the text position they start at, so they follow your edits, also when line wrapping changes. More: [Notebook internals](./Documents-Internals.md).
