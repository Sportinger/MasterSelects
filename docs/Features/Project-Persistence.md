# Projects and saving

A project holds your timeline, its settings and the history of every change. MasterSelects saves it by itself, a moment after each change.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Choose project dialog: New project, Open existing and Import .msproj, and below them the project overview with five recent projects and Show 2 more.](assets/project/start-dialog.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 631" aria-hidden="true" focusable="false">
<defs><marker id="start-dialog-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 141 L19 141" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="22" cy="141" r="18" /><text x="22" y="141" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M509 56 L509 90" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="509" cy="56" r="18" /><text x="509" y="56" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M834 56 L834 90" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="834" cy="56" r="18" /><text x="834" y="56" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M22 283 L32 283" marker-end="url(#start-dialog-arrow)" />
<circle class="docs-shot-number" cx="22" cy="283" r="18" /><text x="22" y="283" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — New project: an empty timeline. 2 — Open existing: a project folder. 3 — Import .msproj: a project file someone sent you. 4 — A project of the overview: one click opens it.</figcaption>
</figure>

## Try it: your first project

1. Start the editor. The **Choose project** dialog opens. **Open existing** opens a project folder, **Import .msproj** a project file, and a project in the [project overview](./Project-Overview.md) below opens with one click.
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
