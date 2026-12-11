# Undo and versions

Every change you make is kept. Undo steps back through them, the History panel shows them all, and a saved version marks a state you want to find again. For the basics, start at [Projects and saving](./Project-Persistence.md).

<figure class="docs-shot">

<div class="docs-shot-stage">

![The History panel: the list Changes, the search field, the newest change Add timeline clip marked Current at the top, an arrow on each change to restore the version before it, and the field Name current version filled with Before the cut above Save version](./assets/project/history-panel.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 1965" aria-hidden="true" focusable="false">
<defs><marker id="history-panel-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M204 188 L204 272" marker-end="url(#history-panel-arrow)" />
<circle class="docs-shot-number" cx="204" cy="188" r="18" /><text x="204" y="188" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M691 188 L691 272" marker-end="url(#history-panel-arrow)" />
<circle class="docs-shot-number" cx="691" cy="188" r="18" /><text x="691" y="188" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M772 526 L856 526" marker-end="url(#history-panel-arrow)" />
<circle class="docs-shot-number" cx="772" cy="526" r="18" /><text x="772" y="526" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M792 657 L876 657" marker-end="url(#history-panel-arrow)" />
<circle class="docs-shot-number" cx="792" cy="657" r="18" /><text x="792" y="657" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M861 1786 L861 1870" marker-end="url(#history-panel-arrow)" />
<circle class="docs-shot-number" cx="861" cy="1786" r="18" /><text x="861" y="1786" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Collection list: Changes, Versions, Replay and more. 2 — Search history. 3 — Current: where the project is now. 4 — Restore previous version: the state before this change. 5 — Save version: gives the current state a name.</figcaption>
</figure>

## Undo and Redo

**Undo** (Ctrl+Z) takes back your last action, **Redo** (Ctrl+Shift+Z, or Ctrl+Y with the default shortcuts) brings it back. One action is one step: a whole drag, a whole trim, a whole request to the AI assistant, however many changes it made.

Undo leaves your view alone. Zoom, scroll, track heights and the panel layout stay as they are; the selection comes back with the edit. Work the editor does by itself, such as checking a new media file, is skipped: Undo goes straight to your previous edit.

Undo works after a reload too. The history is part of the saved project.

## Nothing gets lost

Undo a few steps and then make a new edit: the steps you undid are not deleted. They stay in the history as a side branch, and the History panel can open them again.

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 560 190" role="img" aria-label="Edits A, B and C in a row. After two Undo steps back to B, a new edit D starts a second row from B. C stays as a branch.">
<rect class="docs-diagram-clip" x="20" y="30" width="70" height="40" rx="6" />
<text x="55" y="56" text-anchor="middle">A</text>
<line x1="90" y1="50" x2="140" y2="50" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="140" y="30" width="70" height="40" rx="6" />
<text x="175" y="56" text-anchor="middle">B</text>
<line x1="210" y1="50" x2="260" y2="50" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4" />
<rect class="docs-diagram-clip" x="260" y="30" width="70" height="40" rx="6" />
<text x="295" y="56" text-anchor="middle">C</text>
<text x="350" y="56">C stays as a branch</text>
<path d="M175 70 L175 130 L260 130" fill="none" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="260" y="110" width="70" height="40" rx="6" />
<text x="295" y="136" text-anchor="middle">D</text>
<rect class="docs-diagram-highlight" x="256" y="106" width="78" height="48" rx="8" />
<text x="350" y="136">your new edit, now current</text>
</svg>
<figcaption>You edit A, B, C, undo back to B and make edit D. C is kept beside it.</figcaption>
</figure>

## The History panel

Open it with **View > Panels > History**. It lists every change with its time and what made it.

The **Collection list** at the top chooses what the panel shows. **Changes** lists every step, newest first. **Branches** lists the side branches, **Versions** your saved versions, **Starting points** the beginnings of the history and **Imported history** the past of a project from an older version of MasterSelects. **Replay**, **Variants** and **Not applied** are described below.

**Search history** keeps the rows whose name or origin contains your words.

**Undo** and **Redo** at the top work like the shortcuts.

Click a row to open the project as it was after that change. The arrow beside a row, **Restore previous version**, opens the state just before it. **Current** marks where the project is now. Arrow keys, Page Up, Page Down, Home and End move through the list, Enter opens the selected change.

**Name current version** and **Save version** give the state you are looking at a name, such as "Before the cut" or "Premiere". A saved version stays reachable however much you edit afterwards. It is not the same as saving: saving happens by itself.

### Replay

**Replay** plays back how the open composition grew, one edit after the other, as small clips on tracks. **Play** runs it, the slider steps through it by hand, **Older** loads earlier edits and **Newest** goes back to the latest. Looking changes nothing. **Restore** takes the whole project back to the edit you are looking at; Undo brings you forward again. While others edit the project with you, Restore is off, because it would take back their work; in a read-only tab too.

### Variants and Not applied

**Variants** are copies of a composition to try things in, and **Not applied** lists your edits that someone else changed in a shared project. Both are explained in [Working together](./guides/working-together.md).

## When a project crashes on open

When the editor fails, it shows **Something went wrong**. Try **Reload** first: it opens your project again from its last save. If it fails again and an older version exists, **Open previous version** opens the project as it was one step earlier. Nothing is deleted.

The toolbar then says **Older version, 1 step back** (or more steps), with buttons beside it. **Older** goes one more step back. **Back to latest** opens the newest version again. Editing from the older version goes on from there, and the newer steps stay in the history.

In a [shared project](./guides/working-together.md) the older version is shown on your device only, read-only ("…, only on this device"), and the others keep working. **Keep this version** makes it the newest version for everyone, as one edit that Undo takes back.

## Limits

- Switching to another project is not an Undo step.
- Undo does not stop an export, restart an AI request or erase the chat.
- Restore in Replay is off while others edit the project with you.
- A history from an older version of MasterSelects keeps what it recorded. A step it holds no saved state for is marked **Uncertain** and cannot be opened.

## Technical details

How revisions, branches and saved versions are stored: [Project repository and history](./Project-Repository.md).
