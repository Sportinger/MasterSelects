# Open, copy and send projects

Start, open, copy, rename and pass on a project. For the basics, start at [Projects and saving](./Project-Persistence.md).

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The open File menu with New Project, Open Project, Open Recent, Save now, Duplicate project, Export .msproj archive, Gather project files and Rename Project](./assets/project/file-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 914" aria-hidden="true" focusable="false">
<defs><marker id="file-menu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 185 L54 185" marker-end="url(#file-menu-arrow)" />
<circle class="docs-shot-number" cx="22" cy="185" r="18" /><text x="22" y="185" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M22 278 L54 278" marker-end="url(#file-menu-arrow)" />
<circle class="docs-shot-number" cx="22" cy="278" r="18" /><text x="22" y="278" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M22 363 L54 363" marker-end="url(#file-menu-arrow)" />
<circle class="docs-shot-number" cx="22" cy="363" r="18" /><text x="22" y="363" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M22 448 L54 448" marker-end="url(#file-menu-arrow)" />
<circle class="docs-shot-number" cx="22" cy="448" r="18" /><text x="22" y="448" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Open Recent: your last projects. 2 — Save now: waits until everything is written. 3 — Duplicate project...: a copy to go on with. 4 — Export .msproj archive...: one file to send or keep.</figcaption>
</figure>

## Options

### The Choose project dialog

It opens when the editor starts without a project.

**Resume “name”** appears first when your last project needs folder access again, for example after a browser restart. One click allows access again; your media need no relinking.

**New project** starts an empty timeline. Type a **Project name** and press **Continue**. In Chrome and Edge a folder dialog asks where the project goes, and MasterSelects makes a folder with its name there. A folder that already holds a project is refused. With the [Native Helper](./Native-Helper.md) running, Firefox and Safari ask for a folder too; otherwise the project goes into browser storage. Names have up to 120 characters, without `< > : " / \ | ? *`, not ending in a full stop and not a name Windows reserves, such as CON or NUL.

**Open existing** opens a project folder in Chrome and Edge. Pick the project's own folder. In other browsers it lists the projects stored on this device.

**Import .msproj** opens a project file someone sent you, or one you downloaded. It is copied into browser storage as a new project, named after the project inside it ("Name (2)" when the name is taken). **Cancel import** stops it and leaves your open project as it was.

The [project overview](./Project-Overview.md) follows: your last projects, newest first, with pictograms for cloud, this device, sharing and payment. Its tooltip names the place: **Folder**, **Native** (a folder through the Native Helper), **Browser local** or **Temporary**. A temporary copy always comes after the permanent project of the same name.

### The File menu

**New Project...** (Ctrl+N) asks for the name in *Create a new project*, then **Choose Location** opens the folder dialog (**Create Project** where projects live in browser storage). **Open Project...** (Ctrl+O) opens the folder dialog in Chrome and Edge; a folder holding a single `.msproj` file and nothing else opens that archive as a project. In other browsers it opens *Open project*: the projects stored in this browser and **Import .msproj archive…**. **Open Recent** lists your last projects; **Clear Recent Projects** empties that list and deletes no project.

**Save now** (Ctrl+S) waits until every change, the playhead and the panel layout are written. Saving runs by itself; this is only for the moment you want to be sure.

**Duplicate project...** (Ctrl+Shift+S) opens *Save project as*: give the copy a name, then **Save As**. It makes a separate project from your current edit and opens it. The project it came from keeps its last saved state. Use it to try something risky, or to start the next show from this one.

**Export .msproj archive...** writes the project into one file to send or keep: [The project archive](#the-project-archive). **Gather project files...** puts the project and every file it uses into one ZIP: [Gather project files](./Gather-Project-Files.md).

**Rename Project...** changes the name the editor shows for the project. Its folder on disk keeps its old name, as the dialog says.

**Clear All Cache & Reload** asks first, then empties the browser's MasterSelects data: settings, the recent list, saved folder access and stored keys. Your projects stay, but folder projects must be picked again afterwards.

**Project Info** shows **✓ Content confirmed** when every change is on disk, **● Saving accepted changes** while it writes, and **Read-only browsing** in a tab that cannot edit.

### The save status

The **Save status** chip in the toolbar says where your project stands. Hover it for the details.

- **Saved** – everything is on disk. A click shows where the project is kept. **Saved - Browser local** (or **Browser local, may be cleared**) is the same for a project in browser storage: [Where projects live](./Project-Storage.md).
- **Saving…** – changes are on their way to disk. The chip cannot be clicked meanwhile.
- **Saved - Temporary storage** – a click opens **Save permanently**.
- **Saved - storage almost full** – a click opens **Save As** to put the project somewhere else.
- **Browser recovery** – no project is open, and your edits are kept in the browser. **Preparing recovery…** while it starts, **Recovery unavailable** when the browser refuses.
- **Access paused**, **Save failed**, **Storage full**, **Project files missing** – a click does what helps: [When a project goes wrong](./Project-Problems.md).
- **Read-only** – this tab cannot edit, for example next to a tab with an older editor. The chip cannot be clicked; use **Take over editing**: [Two tabs](#two-tabs).

### While a project opens

The same place in the toolbar says what is still loading, most visible first, with a small spinner: **Connecting media…** while the composition's files are opened, **Loading media…** while playback starts (the preview fills in afterwards), **Building thumbnails…**. "+n" means more work is running; the tooltip lists it all. **Verifying media x %** checks new media files once, so the project can tell later whether a file changed. The note disappears when everything is loaded.

### The project archive

**Export .msproj archive...** opens **Export project archive**. Choose what goes in, then **Export .msproj**. The file is named after your project.

**History** decides how much of the past comes along. **Current state**, the default, is the project as it is now. **Named version** is one version you saved in the History panel. **Selected branch tips** and **All history** keep more of the past and make larger files.

**Include conversations and job journals** adds the AI chat and job records. Off by default.

**Include saved workspace views** keeps the panel layout, playhead and zoom. On by default.

**Include verified original media** puts your original media files into the archive, so it opens anywhere. Off by default: the archive then holds links only, and the media must still be reachable when the project is opened again. With media on, the export stops if an original cannot be checked.

## Two tabs

Open the same project in two tabs or windows of one browser and edit in both. Layout, selection and playhead stay separate per tab. If one tab closes, the other goes on. More: [Working together](./Collaboration-Protocol.md#several-tabs).

Right after an update, a tab with the old editor and a tab with the new one cannot edit together: the later one opens **Read-only**. **Take over editing** there asks the other tab to save and become read-only; then this tab edits. If no tab is editing, the button reads **Enable editing**. If the editing tab does not answer (it is frozen or asleep in the background), the toolbar says so: switch to that tab or close it, then try again. When the editing tab saves something new, a read-only tab says *This project changed in another tab* and offers **Reload**. Reload old tabs to edit together again.

## Old projects

Project folders and `.msproj` files from older versions open as they are. The first time, MasterSelects adds its new project files to the same folder and leaves the old files untouched, so an older version can still read them. A folder an older version converted into a separate copy asks once in *Project already converted*: **Open converted project…** goes on with that copy, **Convert here** converts this folder instead.

## Limits

- Tabs edit a project together only in one browser and with the same editor version.
- Switching to another project is not an Undo step.
- An archive without original media needs those media on the computer that opens it.
- Firefox and Safari have no folder dialog. Without the [Native Helper](./Native-Helper.md) they keep projects in browser storage.

## Technical details

Archives, imports and tab handover: [Projects: inside](./Project-Internals.md). The file format: [Project repository and history](./Project-Repository.md).
