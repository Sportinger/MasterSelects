# Projects: inside

For developers and agents. User docs: [Projects and saving](./Project-Persistence.md), [Open, copy and send](./Project-Open-Save.md), [Where projects live](./Project-Storage.md), [Undo and versions](./Project-History.md) and [When a project goes wrong](./Project-Problems.md). The repository format, transactions and history: [Project repository and history](./Project-Repository.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 200" role="img" aria-label="Editor stores feed the project lifecycle and the transaction coordinator. The coordinator sends revisions to the storage worker, which writes through one of four backends: a folder (File System Access), OPFS, the IndexedDB fallback or the Native Helper. All four hold the same repository format.">
<rect class="docs-diagram-lane" x="10" y="20" width="150" height="60" rx="6" />
<text x="85" y="46" text-anchor="middle">Editor stores</text>
<text x="85" y="66" text-anchor="middle" class="docs-diagram-muted">timeline, media, UI</text>
<line x1="160" y1="50" x2="200" y2="50" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="200" y="20" width="170" height="60" rx="6" />
<text x="285" y="46" text-anchor="middle">Lifecycle and</text>
<text x="285" y="66" text-anchor="middle">transaction coordinator</text>
<line x1="370" y1="50" x2="410" y2="50" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="410" y="20" width="140" height="60" rx="6" />
<text x="480" y="56" text-anchor="middle">Storage worker</text>
<line x1="480" y1="80" x2="480" y2="110" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="200" y="110" width="110" height="40" rx="6" />
<text x="255" y="135" text-anchor="middle">Folder (FSA)</text>
<rect class="docs-diagram-clip" x="320" y="110" width="110" height="40" rx="6" />
<text x="375" y="135" text-anchor="middle">OPFS</text>
<rect class="docs-diagram-clip" x="440" y="110" width="130" height="40" rx="6" />
<text x="505" y="135" text-anchor="middle">IndexedDB fallback</text>
<rect class="docs-diagram-clip" x="580" y="110" width="130" height="40" rx="6" />
<text x="645" y="135" text-anchor="middle">Native Helper</text>
<line x1="255" y1="110" x2="645" y2="110" stroke="currentColor" stroke-width="2" />
<text x="455" y="180" text-anchor="middle" class="docs-diagram-muted">same repository format in every backend</text>
</svg>
<figcaption>Edits become revisions in the coordinator; the storage worker writes them through one backend.</figcaption>
</figure>

A project is a repository with continuous saving and branching history ([Project repository and history](./Project-Repository.md)). This page covers everything around it: where it is stored, how it is opened and handed over, folder permissions, temporary storage, media links, archives and the save status.

### Storage backends

| Backend | Location | Access |
|---|---|---|
| File System Access | a folder the user picked | browser permission on a stored handle |
| OPFS | browser profile and site origin | none needed |
| IndexedDB fallback | `ms-browser-project-storage` | none needed |
| Native Helper | a granted local folder | helper protocol, operating-system lock |

All of them hold the same repository format. IndexedDB also caches handles and derived metadata; it is never the authoritative history, and a lost index is rebuilt from committed records.

**Choosing the store.** OPFS is the default browser store. WebKit (every iOS and iPadOS browser) can refuse it with an opaque `UnknownError` while its storage process resumes, in Private Browsing, in in-app browsers or on a nearly full device; opening the project root, the scratch recovery and listing stored projects then retry after 200 ms, 600 ms and 1.5 s. Firefox refuses OPFS for good with `SecurityError` in Private Browsing and on Android, Chrome does when site data is blocked, and old browsers (Android Chrome before 109, some WebViews) have none: these go to the IndexedDB fallback at once. Instagram's in-app browser on iOS can finish an IndexedDB open without a connection while it refuses OPFS; that counts as the same transient failure and ends as a warning, not a code error. The fallback serves the same directory and file handle surface, so creating, saving, scratch recovery and `.msproj` export keep working. The choice is made on the first storage access and kept for the tab (`sessionStorage`); the storage worker adopts it, so one project never spans both stores. Locations carry an explicit `store` (`opfs` or `indexeddb`). `VITE_MS_FORCE_BROWSER_STORAGE=indexeddb` forces the fallback in a dev server; production builds ignore it.

A browser without OPFS or writable file streams (an older iOS Safari) cannot open the scratch recovery; that is logged as a warning about the environment. Browser backends advertise writing only with writable file streams and Web Locks ([Recovery and writer failures](./Project-Repository.md#recovery-and-writer-failures)).

**Native Helper.** The helper checks granted paths and negotiates repository write support. A connected helper with ordinary file commands does not prove that it can own a repository writer; protocol or ownership failures are reported, never answered by weakening the commit protocol. iOS, iPadOS and Android never try the desktop helper.

### Opening and switching

The **Choose project** dialog (`EditorProjectSelectionOverlay.tsx`) offers Resume, New project, Open existing, Import .msproj and the recent entries. Cancelling a picker leaves the current project and the typed name intact; invalid names and storage failures stay visible in the dialog. A folder that already holds a project for **New project**, or one without a project for **Open**, is a normal answer (`projectBackendAvailability.ts`): the person is told what to do and no error is reported.

Opening prepares the new session before activation. A switch flushes the previous session first; a failure leaves it available. An open edit ends first: a drag or a phone sheet is saved, the guided tour's demo clip is removed, and both are logged. Recent, startup, Android and Native Helper entry points use the same handoff. Project switches are outside content undo.

An existing repository opens from its `project.msrepo.json`. Older `project.json` folders and `.msproj` packages are converted in place on first open through a separate, read-only import path; the old files stay byte-identical ([Legacy import](./Project-Repository.md#legacy-import-and-transport)). Fields the editor does not store are left out and logged; they never stop an open. An incomplete or unreadable source is reported instead of being replaced with a blank project. An effect whose stored operator graph this editor cannot read is switched off, the person is told, and the graph stays in the effect (`__unreadableOperatorGraph`), so the project still opens and saves.

During an open, media entries exist before their runtime files are restored. Composition previews log such clips at debug level as "not loaded yet" and rebuild once the file arrives; an entry that stays without a file outside a load is reported as offline.

The **Import .msproj** box and **File > Open Project** in browsers without a folder picker copy an archive into a new browser-storage project folder named after `projectName` in the archive manifest (`Name`, `Name (2)`, …; older archives use the file name). The archive streams from disk; the log line `Project archive copied into browser storage` reports setup and copy times. An incomplete copy or an import that does not open is removed. **Cancel import**, Escape or closing the dialog aborts the copy, restore or conversion and removes the partial folder and its staging; the open project keeps its state and save status. A repository archive's copy is removed after restore; an older package stays, because its converted project still reads it. The stored-project list shows only folders with `project.msrepo.json`, `project.json` or a not yet imported `.msproj`.

### Folder access

Chrome keeps File System Access grants for the browsing session only, unless the user chose "Allow on every visit". After a browser restart, or once every tab of the site closed, a stored handle reports `prompt`; a same-tab reload (including the version reload after a deploy) keeps it. A deploy changes no stored handle, recent entry, workspace id or repository. The editor never reopens such a project silently and never treats it as lost: the chooser shows **Resume “name”** first, the toolbar the same Restore action, also over the startup scratch recovery (`pendingProjectResume.ts`). The click re-grants the project folder and, in the same gesture and before the project loads, the project's known media source folders and media linked as single files (remembered with the recent entry; already granted ones cost no prompt; at most 8 further file prompts, `MAX_MEDIA_FILE_PROMPTS_ON_OPEN`). Access still missing is logged and offered by the Reconnect media dialog. A last-project folder deleted or moved on disk is not restored: startup logs it, forgets the handle and opens without a project.

**Lost handles.** When Chrome evicts site storage (a full disk), the handles in IndexedDB are gone while the recent list in localStorage usually survives. Clicking such an entry asks for its folder (`fileService/recentProjectOpening.ts`). The chosen folder's `project.msrepo.json` must carry the repository id the entry remembers (older entries without one accept a folder with the entry's name); its direct subfolders are checked too. The right folder is stored again under the entry's handle key with read-write access; media folders are re-allowed as on a normal reopen.

**Picker ids.** Chrome remembers the last folder chosen per picker `id` and site in the browser profile's settings, not in site storage, so that memory survives the eviction. `pickerMemory.ts` gives every project its own ids:

| Picker | Id |
|---|---|
| New project, Save As, Save to a folder | new `ms-p-…` (`folderPickerId`) |
| Recovery from a recent entry | the entry's id, or a derived one |
| Open existing | the shared `ms-project-open` |
| Relink and Reconnect media | `ms-m-…` from the lineage id |
| Media pickers without a project | `ms-media-reconnect` |

A `startIn` handle wins over an id's memory, which wins over a well-known `startIn` such as Documents (File System Access spec, Chromium's `ResolveDefaultDirectory`). Project pickers pass Documents, so the id's memory decides whenever it exists. Media pickers pass a remembered folder handle when there is one; without one, the project folder is passed only while the project's media id was never used (`ms-picker-ids-used` in localStorage). Chrome keeps at most 32 picker ids per site and drops the least recently used. A project never picked with its own id starts in Documents on its first recovery; a new project's id remembers its parent folder, so recovery opens one level above the project folder.

**Paused access.** Chrome can withdraw a session grant while a project is open. The storage worker reports a refused read or write (`NotAllowedError`, `SecurityError`) with repository code `access` (`permission` stays reserved for policy refusals). Returning to the tab, window focus and a 30-second check (`folderAccessWatch.ts`) also query the project folder and the media locations this session opened. The toolbar shows *Folder access was paused by the browser* with **Re-allow**; the status reads **Access paused** and re-allows on click, as does Ctrl+S. Edits keep committing and their writes stay queued in order; Re-allow asks for the project folder first, then this session's media folders and files, and republishes every queued write before the pause clears (`folderAccessPause.ts`). Media whose access worked earlier in the session stay "not opened yet" instead of offline, and export explains the pause. Media of a linked media folder (`sourceRootId`) whose stored folder handle only waits for the prompt are paused the same way even when nothing was granted in this session yet, e.g. after a reload: the toolbar then says *Folder access missing* with **Allow folder access** (`missing` in the pause state), instead of the reconnect dialog with **Relink**. `reloadFile` reads such media through the folder and `sourceRelativePath`, asking for the folder once. The cloud upload opens media that are still "not opened yet" before it reports a file as unreadable, and looks again when a file becomes readable (`cloudUpload.ts`). A write cut off after its file was created leaves an empty file whose removal was refused too; immutable records are never empty, so a retry finishes that file instead of reporting a conflict.

**Installed app.** `public/manifest.webmanifest` (start URL and scope `/editor`, standalone, `#0f0f0f`) makes the editor installable in Chrome and Edge. The scope keeps website and docs links in the browser and keeps the app in the full editor on a phone instead of `/m`. Chrome keeps File System Access grants of an installed app across restarts. While `beforeinstallprompt` is available and the editor does not run as an app, the Resume chooser and the Reconnect media dialog show **Install MasterSelects to keep folder access** (`InstallAppHint.tsx`, logged as `AppInstall`; dismissal is remembered per device). There is no service worker; the manifest does not cache the app. The icons in `public/icons/` come from `node scripts/generate-pwa-icons.mjs` (needs ffmpeg).

### Media links and reconnecting

A source-root identifier and a relative path describe each linked original; directory handles stay in local handle storage (`mediaSourceRoots.ts`). Saved media locations belong to the browser's project workspace with layout and playhead. Every tab of a browser reuses one workspace; a workspace that never stored a value (another browser, origin or machine) reads it from the most recently written workspace of the project.

Opening a composition checks all its sources in the background (nested clips and multicam angles included, the playhead first), so the Reconnect media dialog (`MediaReconnectOverlay.tsx`) appears once after the check. It groups missing media by the folder they were last found in, named with the picked folder and the subfolder inside it. **Allow** re-allows a folder the browser still remembers (**Allow all** does all of them and up to 8 single files, `MAX_FILE_ACCESS_PROMPTS`); **Choose…** opens a picker for a folder the browser no longer knows or that no longer holds the files. A chosen folder that holds a known folder's saved media takes that folder's place. **Other folder or drive…** searches any folder; its picker uses the project's media id. Allowed folders are searched automatically, one search at a time, when media go offline that no search has looked for. Full-content source hashing pauses while media are reconnected. When a folder search finds several files for one media item, the file named exactly like the media wins over files that only share an older saved name; size and content are still verified. In a read-only tab the dialog offers **Take over editing**, because it cannot save new locations.

Where the browser cannot keep a file handle (WebKit refuses with `DataCloneError`, measured with a real aborted probe write, never the user agent), or for files without a reopenable location such as `<input>` picks, imports and relinks are copied into the project's `Raw/` folder, in named projects and in the scratch recovery, in OPFS and in the fallback. **Edit → Settings... → Import → Copy media that cannot stay linked** holds the per-device choice (`ms.media.linkWhenNotDurable`, `mediaCopy/mediaLinkDurability.ts`). **Media Source → Link proxy file…** links a playable copy; exports switch to the original for the run, and an unreachable original keeps the proxy with a warning (`withOriginalMediaSources`, `linkedMediaSources.ts`).

The size-plus-prefix fingerprint is a lookup hint only. Source identity is a full-content SHA-256, computed in the storage worker one file at a time and checkpointed every 512 MB per file in IndexedDB, so a reload continues where it stopped. A relink keeps the stored hash when the new file has the verified length and the same fast fingerprint. The toolbar shows **Verifying media x %**, and while a project loads, **Connecting media…**, **Loading media…** and **Building thumbnails…** (`toolbarActivityText.ts`).

### Temporary storage and Save permanently

While the IndexedDB fallback is active, the chooser and the phone home show **Projects are only kept temporarily in this browser** with the reason, the status reads *Temporary storage*, and **Temporary · Save permanently** opens `SavePermanentlyDialog.tsx` (copy in `savePermanentlyCopy.ts`). It offers only what the device supports, best first:

- **Save to a folder** (picker or Native Helper): a Save As copy with history, journals and workspace views; the editor switches to it. Verification reads the new folder's own session (same lineage, writable, holds the last confirmed revision; one re-read on a failed read). If only the latest edits failed after the switch, it saves once more and names the edits still waiting. A copy that opened but does not verify is reported as such and the temporary copy is kept.
- **Keep in this browser** (when OPFS opens and accepts a write in this tab now): copied into OPFS as a new repository and adopted by the project core, so thumbnails, waveforms and caches follow; the tab then uses OPFS across reloads.
- **Download project file**: a `.msproj` with full history; the project stays temporary.

Save permanently refuses while the project is open in another tab ("Close the other tabs, then save it permanently", `permanentSave/browserStorageMigration.ts`), because the old copy goes away under them too. A temporary copy is removed only after its permanent copy is open, writable and holds the last confirmed revision, and it then leaves the recent list. The scratch recovery is never deleted. **Ask to keep it** calls `navigator.storage.persist()`; creating or opening a browser project asks without waiting for the answer (Firefox replies only after its prompt, Chrome decides silently and denies localhost). When a tab on OPFS still finds projects in the fallback database, the button reads "Move N temporary projects" and moves them with a byte-verified copy (SHA-256 per file) under their writer lock, skipping projects open in another tab.

Moving between stores never locks a project read-only: the writer registry (`ms-repository-identity-locations`, `repositoryLocationIdentity.ts`) treats `opfs:<origin>:<path>` and `indexeddb:<origin>:<path>` of one repository as the same project changing store, and a renamed moved project takes over the writer registration from its verified source. Save As and Backup write every changed view first, and a copy gets its name before the editor opens it. Duplicates contain only `project.msrepo.json` and `.masterselects/` at the root; `archive-manifest.json` is written only into `.msproj` staging.

**iPhone and iPad.** `resolveAppleHomeScreenMode()` (`src/utils/mobileAppleWebKit.ts`) tells a Home Screen app (`navigator.standalone`, `display-mode: standalone` or `fullscreen`) from a browser tab, also for iPadOS's desktop user agent via `maxTouchPoints`. In a tab, the dialog leads with the five Home Screen steps (`SavePermanentlyHomeScreenStep.tsx`), and browser-local projects get **Not safe yet · Keep safe** until the page runs from the Home Screen or `persisted()` is true; it is hidden while persistence is checked, so it does not flicker. The dialog is portaled above the workspace bar and fits the dynamic viewport minus the safe areas; first focus goes to the recommended action, so no iPad keyboard opens.

### Moved and deleted projects

A project folder found at another place than its writer registration opens read-only, because it may be a copy (`lifecycle/movedProject.ts`). **Continue here** (toolbar, Reconnect media dialog, or a tap on Read-only on a phone) makes the new folder the project's place, but only when the old folder is gone or holds no project or a different one; the browser may ask for access to the old folder to check. The check and the change run under the writer lock. Renaming rewrites only the project root, so media carrying source-identity proofs do not abort the move.

A project deleted on disk while open makes the worker report `NotFoundError` with code `missing`. The status reads **Project files missing** (phone: **Files missing**) and a click opens Save As, which creates the new project from the editor's current state, keeps the open composition, playhead and panels, and ends the old session without its final save. The editor's copy leaves out the repository's internal source proof (`$sourceIdentity`), which a new project refuses to store. If the rescue fails, the old session stays mapped so Save As can be tried again.

### Save status and storage space

`saveStatusModel.ts` derives the chip from the active session: **Preparing recovery…**, **Recovery unavailable**, **Read-only**, **Access paused**, **Project files missing**, **Storage full**, **Save failed**, **Saving…**, **Saved** and **Browser recovery**, with the suffixes *Browser local*, *Browser local, may be cleared* and *Temporary storage*. Pending and failed writes are never shown as saved, and a failure never clears pending work. A save that fails with `QuotaExceededError` (code `quota`) reads **Storage full** with what frees space. For browser projects (OPFS and the fallback) the toolbar reads `navigator.storage.estimate()` after 3 s and every 30 s; below 1 GB it reads **Saved - storage almost full** (**Browser recovery - storage almost full** for the scratch recovery) and logs once per halving (`StorageSpace`, `permanentSave/storageSpace.ts`). Folder projects get no such warning: the estimate measures browser storage, not the folder's disk.

### Archives

**File > Export .msproj archive...** (`RepositoryArchiveDialog.tsx`) exports the current state, a named version, selected branch tips or all history. `.msproj` is an explicit archive, never the continuous-save container. A self-contained archive includes the verified originals its scope needs; unavailable historical bytes are reported, never replaced by a same-named current file. The writer (`repository/archive/zip64Writer.ts`) streams a stored ZIP and uses ZIP64 fields only where a size, an offset or the entry count needs them, so small archives stay classic ZIPs and large ones pass 4 GiB and 65,535 entries. Writing and restoring stop at 100,000 entries (`TRANSPORT_LIMITS.zipEntries`, `archive/streamIO.ts`), and a file name has at most 65,535 bytes. Every local header carries the real CRC and sizes; the manifest is always the first entry and records `projectName`. [Gather project files](./Gather-Project-Files.md) uses the same writer. The file is named after the project (`MasterSelects Project.msproj` for an unnamed one).

Restoring streams entry by entry in archive order. If no entry makes progress for two minutes, the restore fails with "Archive extraction stalled" naming the entry; work that reads no archive bytes reports progress itself. A repository archive is recognised at its first repository entry. Staging goes to `repository-archive-staging/<import>` and is removed once the project holds it, after a failed in-place import and after a cancel; only a failed import into a separate folder keeps it for a resume. The import writes `.masterselects/imports/<import>/target.json` before copying and `complete.json` after, so later opens open the repository directly; a restore that stopped before its commit is refused with a clear message. Embedded originals in `.masterselects/artifacts/` are opened in the background right after activation, two at a time, each verified against its hash.

Duplicates (**Duplicate project...**) get a new repository identity and keep the content lineage. Incremental backups keep the source's descriptor and commit chain; opening a completed backup imports it into a separate editable repository. A backup is complete only after its dependencies are present and confirmed.

### What gets saved

| Category | Examples | Undo |
|---|---|---|
| Project content | clips, tracks, effects, keyframes | yes |
| Other authored data | documents, graphs, MIDI maps | yes |
| Workspace | playhead, zoom, layout | kept apart |
| Journals | chat, job events | no |
| Artifacts | originals, transcripts | by reference |
| Runtime | handles, decoders, GPU | never saved |

Project content also covers compositions, masks, markers, In/Out and master audio; other authored data also tracking results, storyboard decisions, export settings and job definitions; the workspace also tabs, selection, scroll, the loop toggle and inspector state; journals also provider requests and Agent Timeline records; artifacts also attachments, audio bakes and analysis; runtime also object URLs, media elements and workers. Each composition owns its timeline and master audio. A detached effect group stays detached through save, reload, Undo and Redo. Projects saved before batch export open with an empty batch. **Live camera override** stays preview state. Provider credentials and authentication state are never part of project records or archives. Global named layouts stay application preferences; the Output Manager's window position stays browser state.

## Key files

| File | Role |
|---|---|
| `src/services/project/ProjectFileService.ts` | entry point: create, open, save, backends |
| `src/services/project/core/ProjectCoreService.ts` | browser and folder projects |
| `src/services/project/core/browserStorageRoot.ts` | OPFS and IndexedDB fallback choice |
| `src/services/project/repository/lifecycle/` | sessions, handoff, moved projects, handover |
| `src/services/project/pickerMemory.ts` | per-project picker ids |
| `src/services/project/folderAccess/` | paused access, watch, resume |
| `src/services/project/mediaReconnect.ts` | reconnect search and grouping |
| `src/services/project/permanentSave/` | Save permanently, persistence, storage space |
| `src/services/project/repository/archive/` | archive writer, restore, backups |
| `src/components/common/EditorProjectSelectionOverlay.tsx` | Choose project dialog |
| `src/components/common/toolbar/saveStatusModel.ts` | save status chip |
| `src/workers/projectStorage.worker.ts` | storage worker |

## Contracts and invariants

- One repository format for every backend; IndexedDB is a derived index, never the history.
- One writer per repository location. Other tabs of the same browser and editor version edit through the writing tab (`repository/tabs/tabSeats.ts`); a tab with another editor version, or a location owned elsewhere, opens read-only, and read-only navigation publishes nothing.
- A visible edit is not a disk save. Pending, confirmed and failed writes stay distinguishable; a failed flush is never permission to discard work, and permission, quota and I/O failures do not advance the confirmed position.
- A switch flushes the old session before the new one activates; a failed handoff leaves the old project available. Asynchronous jobs keep their original session and source identity, so a late result cannot change another project.
- A temporary copy is removed only after its permanent copy verifies. The scratch recovery is never deleted.
- Old source files are read-only to import; nothing saves back into them.
- Runtime handles never enter project content or archives.
- Archives carry the dependencies of their scope or fail; they never substitute a same-named file.

## Tests

Run targeted files only, never the full suite (`AGENTS.md`).

- Storage choice and fallback: `tests/unit/browserStorageFallback.test.ts`, `projectDbOpfsHandles.test.ts`.
- Opening and recent entries: `editorProjectSelectionOverlay.test.tsx`, `recentProjectRecovery.test.ts`, `recentProjectFolderIdentity.test.ts`, `recentProjectLocation.test.ts`, `pickerMemory.test.ts`, `openProjectWithoutFolderPicker.test.ts`.
- Folder access: `folderAccessPause.test.ts`, `folderAccessResume.test.ts`, `toolbarFolderAccess.test.tsx`, `repositoryAccessLossBackend.test.ts`.
- Save permanently and moves: `savePermanentlyDialog.test.tsx`, `moveProjectToFolder.test.ts`, `movedProject.test.ts`.
- Files missing: `repositoryFilesMissing.test.ts` and the journey `tests/playwright/persistence/project-folder-loss.spec.ts`.
- Archives: `repositoryArchiveOutput.test.ts`, `archiveImportCancellation.test.ts`, `archiveImportReopen.test.ts`, `gatherArchiveZip64.test.ts`, `RepositoryArchiveDialog.test.tsx`.
- Tabs and handover: `tabSeats.test.ts`, `writerHandover.test.ts`, `writerHandoverFollowups.test.ts`.

## Debugging

- Logger modules: `ProjectSelection`, `PendingProjectResume`, `BrowserStorageRoot`, `BrowserStorage` (retries), `FolderAccess`, `MediaReconnect`, `MovedProject`, `WriterHandover`, `PermanentSave`, `StorageSpace`, `ProjectArchiveExport`, `AppInstall`; enable with `Logger.enable('FolderAccess,PermanentSave')`.
- `window.__MS_PROJECT_LOAD__` holds the reports of the latest opens, creates and saves (`load/projectLoadTelemetry.ts`) ([Project repository: debugging](./Project-Repository.md#debugging)).
- Test the fallback on a device whose OPFS works with `VITE_MS_FORCE_BROWSER_STORAGE=indexeddb`.
- Open, relink and folder flows can be driven without a person picking folders: `scripts/local-project-harness.mjs`.
