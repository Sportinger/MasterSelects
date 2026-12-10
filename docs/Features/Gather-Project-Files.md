# Gather project files

**File → Gather project files…** puts a project and every file it uses into one ZIP, wherever the files are: in the project folder, in other folders, in browser storage, or only on another device or in the cloud. Use it to hand a project to someone, to move it to another computer or to keep a complete copy.

The ZIP is a `.msproj` file. Open it with **File → Open** and the project comes back with all its media. On a
computer that has no project open yet, the start screen ("Choose project") offers **Import .msproj** directly.

1. Open **File → Gather project files…**. The editor first checks where every media file is.
2. Read the overview: how many files are ready and how large they are together, how many have to be fetched from another device or the cloud, and how many are missing.
3. Click **Export ZIP…** and choose where to save it. Your Downloads folder is suggested.

**Tip:** Click **Show missing files** before you export. Each missing file says why it is missing; relink it or allow folder access, then click **Scan again**.

## Options

**Include AI conversations and job journals** – also puts the chats with the AI agent and the job records into the ZIP. Off by default: the media and the project are complete without them.

## What goes into the ZIP

| Where the file is | What happens |
|---|---|
| In the project's own storage | It goes in as it is. |
| In the project folder or another folder | It is read from there. |
| Only on another device or in the cloud | It is downloaded first. |
| Unreachable, or changed since import | It is listed as missing and stays offline in the ZIP. |

Every file is checked while it is written: a file that changes during the export stops it, so a ZIP never holds a wrong copy.

## Limits

- The ZIP is written piece by piece, so it can be larger than the memory of your computer, but the disk you save to needs room for the whole file.
- Opening the ZIP copies the project into browser storage, which needs room for it there too.
- Live inputs (cameras, screen capture) and frame sequences are not single files and are not included.
- Saving to a chosen place needs Chrome or Edge on a computer. Other browsers save the ZIP as a download.

## Technical details

- The ZIP is a repository archive of the current state (`history: current`, workspace views, `media: self-contained`); see [Projects and saving](./Project-Persistence.md#archives-duplicates-and-backups).
- Writer: `src/services/project/repository/archive/zip64Writer.ts`. Stored entries, real CRC and sizes in every local header (the CRC is filled in through a positioned write; without one, each entry is read twice), ZIP64 extra fields, ZIP64 end record and locator only where needed. The manifest is the first entry, so `archiveManifestProbe.ts` finds it at offset 0 and also follows a ZIP64 end record.
- Large originals (8 MB and more) are not copied into the export staging: `StreamedOriginals` (`archive/streamedOriginals.ts`) streams them from their source after the staged repository files and checks their SHA-256 on the way. The staging still verifies the repository through recovery proofs for these blobs; the restore verifies every blob again.
- Sources: `src/services/project/gather/gatherSources.ts` sorts every media item into embedded, ready, fetch or missing (opening deferred linked media first); `gatherArchive.ts` fetches remote originals with `loadOriginalsForExport` and resolves each media record to its bytes. Missing originals are recorded in the manifest (`missingOriginals`, `selfContained: false`).
- Dialog: `src/components/common/toolbar/GatherProjectDialog.tsx`, in the shared menu dialog look (`menuDialogs.css`, `MenuDialogHeader`).
- Tests: `tests/unit/gatherArchiveZip64.test.ts`, `gatherStreamedOriginals.test.ts`, `gatherSources.test.ts`, `GatherProjectDialog.test.tsx`.
- Collect into the project folder (not in the menu yet): `src/services/project/gather/collect/`. `collectPlan.ts` plans targets in the project's media folder, mirroring the Media panel folders or sorted by type (Video, Audio, Images, 3D, Other), optionally renamed after the panel name, with ` (2)` on clashes; one file used by several items, or the same content twice, is collected once; remote originals and sources marked to keep are copied, never moved. `collectRun.ts` walks each file through planned → copying → verified → switched → saved → removed | kept and writes its journal before every step: a source is removed only after its copy was read back with the right size and SHA-256 and the project pointing to it was saved, and only when the source is unchanged. A stopped run (cancel, closed tab, full disk, failed save) continues from the journal. `collectFileAccess.ts` holds the project-folder target and the source removers (native helper by path, the source folder with readwrite access, Chrome's `FileSystemHandle.remove()`); during a run they only query permissions, because asking needs a click. `FileSystemHandle.move()` is not used: outside browser storage it is still behind a flag. Tests: `collectPlan.test.ts`, `collectRun.test.ts`, `collectFileAccess.test.ts`.
