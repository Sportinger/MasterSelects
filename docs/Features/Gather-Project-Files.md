# Gather project files

**File → Gather project files…** brings together every file a project uses, wherever the files are: in the project folder, in other folders, in browser storage, or only on another device or in the cloud. It does this in two ways:

- **Export as ZIP** puts the project and all its files into one ZIP. Use it to hand a project to someone, to move it to another computer or to keep a complete copy.
- **Collect into project folder** moves the files into the project's own media folder, sorted into folders. Use it to tidy up a project whose media lie all over the disk.

## Export as ZIP

The ZIP is a `.msproj` file. To open it, choose **Import .msproj** in **Choose project** when the editor starts; the project comes back with all its media. With a project open: in Chrome or Edge, put the `.msproj` alone into an empty folder and choose that folder with **File → Open Project...**; in Firefox and Safari, **File → Open Project...** offers **Import .msproj archive…**.

1. Open **File → Gather project files…** and keep **Export as ZIP** selected. The editor first checks where every media file is.
2. Read the overview: how many files are ready and how large they are together, how many have to be fetched from another device or the cloud, and how many are missing.
3. Click **Export ZIP…** and choose where to save it. Your Downloads folder is suggested.

**Tip:** Click **Show missing files** before you export. Each missing file says why it is missing; relink it or allow folder access, then click **Scan again**.

### Options

**Include AI conversations and job journals** – also puts the chats with the AI agent and the job records into the ZIP. Off by default: the media and the project are complete without them.

### What goes into the ZIP

| Where the file is | What happens |
|---|---|
| In the project's own storage | It goes in as it is. |
| In the project folder or another folder | It is read from there. |
| Only on another device or in the cloud | It is downloaded first. |
| Unreachable, or changed since import | It is listed as missing and stays offline in the ZIP. |

Every file is checked while it is written: a file that changes during the export stops it, so a ZIP never holds a wrong copy.

## Collect into project folder

1. Open **File → Gather project files…** and select **Collect into project folder**.
2. Choose how the folders look: **Like the Media panel** (the default) or **By type** (Video, Audio, Images, 3D).
3. Read the overview: how many files are moved, how many are only copied and why, which are left out, and how much free space the copies need.
4. Click **Collect … files**. The editor asks once for permission to change the folders the files come from.

Each file is copied first and the copy is checked. Then the project switches to the copy and is saved. Only after that is the original removed. If something stops the run (you cancel, close the tab, or the disk is full), nothing is lost. Open the dialog again and click **Continue**.

**Tip:** Click **Show what goes where** before you start. It lists every new place and the place each file comes from.

### Options

| Option | What it does |
|---|---|
| **Rename files after their Media panel names** | The file gets the name it has in the Media panel. A name that is taken gets " (2)". |
| **Copy instead of move** | The originals stay where they are. |
| **Also re-sort files already in the project folder** | Files that already lie in the media folder are moved into the new structure too. |

### When a file is only copied

| Situation | What happens |
|---|---|
| It lies in another project's folder | It is copied, so the other project keeps it. |
| It is stored inside the project, or comes from another device or the cloud | A copy goes into the media folder. The stored original stays. |
| You picked it as a single file and the browser cannot delete it | It is copied. |
| The browser has no access to the folder it lies in | It is copied. |
| It is missing or changed since import | It is left out. |

### The log

Every run writes a log into the project folder, under **Gather Logs**: a text file that lists each file as "from → to", and the same in JSON. Click **Show log** after the run to see it in the dialog. With the log you can find and restore any original by hand.

## Limits

- The ZIP is written piece by piece, so it can be larger than the memory of your computer, but the disk you save to needs room for the whole file.
- Opening the ZIP copies the project into browser storage, which needs room for it there too.
- Live inputs (cameras, screen capture), 3D model sequences and splat sequences are not single files and are not included.
- Saving to a chosen place needs Chrome or Edge on a computer. Other browsers save the ZIP as a download.
- Collecting needs a project saved in a folder on your computer (Chrome or Edge). A project kept only in browser storage has no folder to collect into.
- The copies need free space first, also for files that are moved: an original is removed only after its copy is complete.

## Technical details

- The ZIP is a repository archive of the current state (`history: current`, workspace views, `media: self-contained`); see [Projects: inside](./Project-Internals.md#archives).
- Writer: `src/services/project/repository/archive/zip64Writer.ts`. Stored entries, real CRC and sizes in every local header (the CRC is filled in through a positioned write; without one, each entry is read twice), ZIP64 extra fields, ZIP64 end record and locator only where needed. The manifest is the first entry, so `archiveManifestProbe.ts` finds it at offset 0 and also follows a ZIP64 end record.
- Large originals (8 MB and more) are not copied into the export staging: `StreamedOriginals` (`archive/streamedOriginals.ts`) streams them from their source after the staged repository files and checks their SHA-256 on the way. The staging still verifies the repository through recovery proofs for these blobs; the restore verifies every blob again.
- Sources: `src/services/project/gather/gatherSources.ts` sorts every media item into embedded, ready, fetch or missing (opening deferred linked media first); `gatherArchive.ts` fetches remote originals with `loadOriginalsForExport` and resolves each media record to its bytes. Missing originals are recorded in the manifest (`missingOriginals`, `selfContained: false`).
- Dialog: `src/components/common/toolbar/GatherProjectDialog.tsx`, in the shared menu dialog look (`menuDialogs.css`, `MenuDialogHeader`).
- Tests: `tests/unit/gatherArchiveZip64.test.ts`, `gatherStreamedOriginals.test.ts`, `gatherSources.test.ts`, `GatherProjectDialog.test.tsx`.
- Collect into the project folder: `src/services/project/gather/collect/`. `collectPlan.ts` plans targets in the project's media folder, mirroring the Media panel folders or sorted by type (Video, Audio, Images, 3D, Other), optionally renamed after the panel name, with ` (2)` on clashes; one file used by several items, or the same content twice, is collected once; remote originals and sources marked to keep are copied, never moved. `collectRun.ts` walks each file through planned → copying → verified → switched → saved → removed | kept and writes its journal before every step: a source is removed only after its copy was read back with the right size and SHA-256 and the project pointing to it was saved, and only when the source is unchanged. A stopped run (cancel, closed tab, full disk, failed save) continues from the journal. `collectFileAccess.ts` holds the project-folder target and the source removers (native helper by path, the source folder with readwrite access, Chrome's `FileSystemHandle.remove()`); during a run they only query permissions, because asking needs a click. `FileSystemHandle.move()` is not used: outside browser storage it is still behind a flag.
- Collect wiring: `collectSources.ts` reads each media item's place from the media store (project media folder, connected media folder with `sourceRootId`, a picked file's stored handle, an absolute path for the native helper, or the project's own storage) and gives it a source key a resumed run can resolve again; a folder that holds `project.msrepo.json` belongs to another project, and a folder the browser refused to change stays as it is: their files are only copied, and the overview says so before the run. A picked file that lies inside the open project folder counts as already there (moved only with "Also re-sort"). Before a run, the handle of each picked file is kept under `gather_source_<id>`, because the switch points `media_<id>` to the copy. `collectEditorPorts.ts` maps the logical `Raw/…` paths to the physical media folder (`<Name> Media` in packaged projects), switches the media in a background revision (no Undo step) with the copy's handle, URL and timeline clips, saves with `flushEditorRepository` and the workspace views, and refuses to remove a source that is the copy itself. `collectProject.ts` keeps the journal at `Gather Logs/collect-run.json` and writes `Gather Logs/collect <time>.txt` and `.json` at the end. Card: `GatherCollectPanel.tsx`.
- Tests: `collectPlan.test.ts`, `collectRun.test.ts`, `collectFileAccess.test.ts`, `collectEditorWiring.test.ts`, `GatherCollectPanel.test.tsx`.
