# Projects and saving

A project holds your timeline, its settings and the history of every change. MasterSelects saves it by itself, a moment after each change.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Choose project dialog: New project, Open existing and Import .msproj, and below them the recent projects Interview and Stage Lights, both in a folder.](assets/project/start-dialog.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 311" aria-hidden="true" focusable="false">
<defs><marker id="start-dialog-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 154 L106 154" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="22" cy="154" r="18" /><text x="22" y="154" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M553 23 L553 107" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="553" cy="23" r="18" /><text x="553" y="23" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M850 286 L850 202" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="850" cy="286" r="18" /><text x="850" y="286" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M22 247 L106 247" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="22" cy="247" r="18" /><text x="22" y="247" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — New project: an empty timeline. 2 — Open existing: a project folder. 3 — Import .msproj: a project file someone sent you. 4 — Recent project: its place and when you last opened it.</figcaption>
</figure>

## Try it: your first project

1. Start the editor. The **Choose project** dialog opens. **Open existing** opens a project folder, **Import .msproj** a project file, and a **Recent project** below opens with one click.
2. Click **New project**, type a **Project name** and press **Continue**.
3. In Chrome or Edge, pick the folder your project should go into. MasterSelects makes a folder with the project's name there.
4. Edit. The toolbar says **Saved** a moment after each change.

You never have to save. **Save now** in the File menu (Ctrl+S) only waits until everything is written.

**Tip:** keep your work in a folder on your disk. A folder survives a browser reset; a project that lives only in the browser may not.

## Where your project lives

| Place | You get it in | Safe until |
|---|---|---|
| Folder on this computer | Chrome and Edge on a computer | you delete the folder |
| Browser storage | Firefox, Safari, phones, tablets | site data is cleared |
| Temporary storage | private windows, in-app browsers | the window closes |

Safari also clears browser storage after seven days without a visit. With the [Native Helper](./Native-Helper.md) running, Firefox and Safari can use a folder too. The toolbar always tells you where the open project is: [Where projects live](./Project-Storage.md).

## Find your way

| I want to… | Page |
|---|---|
| open, copy, rename or send a project | [Open, copy and send](./Project-Open-Save.md) |
| know whether my project is safe | [Where projects live](./Project-Storage.md) |
| go back to an earlier state | [Undo and versions](./Project-History.md) |
| fix a project that will not open or save | [When a project goes wrong](./Project-Problems.md) |
| get missing media back | [Missing files](./Media-Missing-Files.md) |
| put a project and all its files into one file | [Gather project files](./Gather-Project-Files.md) |

## Technical details

For developers: [Projects: inside](./Project-Internals.md) · [Project repository and history](./Project-Repository.md)
