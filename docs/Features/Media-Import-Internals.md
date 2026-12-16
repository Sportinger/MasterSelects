[Back to Media panel](./Media-Panel.md)

# Media import: inside

For developers and agents. How files enter a project, how they are copied, saved and found again. User docs: [Bring files in](./Media-Import.md) and [Missing files](./Media-Missing-Files.md). Store and views: [Media panel internals](./Media-Internals.md).

## Importing media

The Source Monitor fits the complete still image into its viewport, preserving
its original aspect ratio even when the composition is 16:9. **Fit view** resets
source zoom and pan; the separate placement **Fit** command targets the timeline.

Canon `.CR2` photos import through the normal file picker or drag and drop. The
browser develops the full-resolution sensor image in a dedicated LibRaw WASM
worker, applies the as-shot camera white balance, and creates an 8-bit sRGB PNG
for thumbnails, source preview, timeline rendering, and export. Originals remain
unchanged and are retained for project save/relink; reopening develops the RAW
again. Decoding is serialized and its runtime PNG cache is limited to 128 MiB.
This is a fixed RAW development, without interactive RAW exposure/white-balance
controls or a 16-bit RAW grading pipeline. Other camera RAW extensions are not
yet advertised. See [Lens Correction](Effect-System.md#lens-correction) for the Canon
EF 24–105 mm profile dropdown and manual
optical corrections.

### Supported Formats

| Type | Formats |
|------|---------|
| **Video** | MP4, WebM, MOV, AVI, MKV, WMV, M4V, FLV |
| **Audio** | WAV, MP3, OGG, FLAC, AAC, M4A, WMA, AIFF, OPUS |
| **Image** | PNG, JPG/JPEG, GIF, WebP, BMP, SVG |
| **Vector Animation** | `.lottie`, `.riv`, Lottie JSON (`.json`, content-sniffed) |
| **Premiere Pro project** | `.prproj` (gzip or plain Premiere XML) |
| **Signal Assets** | CSV as table signals; any other unknown file as a binary signal |

The panel also accepts a few specialized asset types that flow into the timeline as 3D clips:

- `model` files: OBJ, FBX, glTF/GLB
- `gaussian-splat` files: PLY, compressed PLY, SPLAT, KSPLAT, SPZ, SOG, LCC, and SOG-style ZIP payloads

Lottie and Rive imports are treated as first-class media items. `.json` files are accepted when their contents match Lottie structure.

Other files are routed through the universal Signal IR importer. Signal assets can be organized, renamed, labeled, deleted, saved, loaded, and dragged to video tracks. The timeline renderer dispatcher uses real 3D clip paths for renderable model and point-cloud artifacts, while data/document/binary signals use text-summary clips. Source signal metadata is preserved on every materialized clip.

### Import Methods

#### Import Button
Click the **Import** button in the panel header. Uses the File System Access API when available (Chrome/Edge) for native file picker with persistent handles, or falls back to a standard file input.

On touch-first devices, including Android and iPadOS/iOS, the visible Import control is bound directly to the native file input so the browser keeps the required user activation and opens it with one tap. Its media-only filter offers the system photo/video library instead of forcing the Files browser. MasterSelects receives only the photos or videos the user explicitly selects; the browser never gets unrestricted device-file access.

#### Add Menu
The **Add** submenu of the right-click menu and the header's **+ Add** button hold the same entries (`MediaAddItemsMenu.tsx`). `MediaPanel.css` hides **+ Add** everywhere and the header **Import** except on coarse pointers, so the right-click menu is the visible way in:
- **Composition**: a new composition (the Composition Settings dialog opens first)
- **Folder**: a new folder
- **Import files...**: the same picker as the Import button
- **Live Input...**: a camera, display or composition-feedback input
- **Import Gaussian Splat...**: a splat file as a 3D item

Text, Solid and Blank Clip layers, and the **3D** and **Motion** layers, are added on the timeline: right-click empty space on a video track → **Add Layer**. See [Timeline](./Timeline.md) and [Text Clips](./Text-Clips.md).

#### Create Comp

Right-click a video, audio file, image, 3D model or Gaussian splat and choose
**Create Comp**. The source starts at time zero in a new composition. Audio uses
an audio track; visual media uses a video track. Source dimensions and duration
are used when available, with the default composition size and a five-second
duration otherwise. Existing compositions and live inputs also support Create Comp.

#### Drag and Drop
- Drag files or folders from the OS anywhere over the open editor: a large blue overlay covers the workspace.
- Drop outside the Timeline to import into Media and reveal the Media Panel. Drops inside the Media Panel preserve folder and Board placement.
- Drop on the Timeline to place clips there using its existing track/position preview. MP3 and other audio files dragged from the desktop are recognized while hovering over an audio track. Internal clip and media drags keep their usual behavior.
- Paste clipboard images or files with `Ctrl+V` while the Media Panel is hovered
- Paste a copied video link (YouTube and other `yt-dlp` sites) with `Ctrl+V` to open the in-panel download dialog with thumbnail and resolution choices ([Media Downloads](./Download-Panel.md#the-download-window))
- Drag folders directly into the panel; nested folders are recreated inside the project
- Multiple files supported
- Attempts to acquire file handles via `getAsFileSystemHandle` for persistence
- Uses directory-entry walking where needed
- Falls back to standard File objects when handles are unavailable

#### Premiere Pro Projects

Dropping or selecting a `.prproj` parses the project incrementally in a worker, then opens a sequence chooser before timeline data is created. The selected Premiere sequences become MasterSelects compositions inside one import folder. The importer preserves video/audio track layout, cuts, trims, clip speed, nested composition references, and static Motion/Opacity values. Video tracks are reversed into MasterSelects' top-to-bottom compositing order.

Media already present in the current MasterSelects project is reused by normalized path and filename. Sources that cannot be identified uniquely are added as missing media with their Premiere path and flow through the normal Relink dialog.

Premiere-attached media remains a single Media Panel item with durable alternate source descriptions. If an original such as BRAW is offline but its attached ProRes `.mov` proxy is available, **Auto** can activate that linked proxy without pretending the original has been relinked. The timeline keeps the original composition-space dimensions while decoding the lower-resolution proxy, so Premiere's proxy scaling is reproduced automatically.

Use **Media Source** in a video's context menu to choose **Auto**, **Original**, or a specific **Linked Proxy**. Linked file handles are restored with the project, and the normal Relink scan can satisfy original and linked filenames independently. While an external linked proxy is active, MasterSelects does not generate another JPEG/WAV proxy from it. ProRes proxy thumbnails use the TurboRes decoder and the persistent thumbnail cache is reused across refreshes.

### Import Pipeline

Media imports use a two-phase approach:

1. **Phase 1 (instant):** A placeholder entry appears immediately in the panel with `isImporting: true`, showing file name and size
2. **Phase 2 (background):** Full processing runs in the background:
   - Media info extraction (dimensions, duration, FPS, codec, bitrate, audio detection)
   - Gaussian-splat stats extraction (container, file size, per-file splat count, and sequence totals)
   - Thumbnail generation (for video and image files)
   - File hash calculation (for deduplication and proxy matching)
   - Copy to project RAW folder when `copyMediaToProject` is enabled, or when the import is forced; the setting is disabled by default
   - Existing proxy detection (by file hash)

The import placeholder reports staged progress instead of presenting an apparently frozen panel. Gaussian scene parsing is deferred until the native scene runtime needs it, then runs in a module worker with parser progress when workers are available. The native timeline path owns that one parse/upload lifecycle and does not also start the legacy renderer's prewarm pass.

**No import waits silently.** Every phase of `processImport` is timed (`window.__MS_MEDIA_IMPORT__`). A phase still running after 15 s is reported while it runs: a warning `Media import still waiting on '<phase>'`, the report's `waitingOn` list, the placeholder's `importWaitingOn` (the list row then reads *still waiting on <phase>…*, the grid badge gets `…` and a tooltip, `getMediaItems` returns the field). The required steps read a fixed part of the file (`classify`, `metadata`, `hash`, `proxy_check`, `source_location`, `object_url`, `handle_store`); after 60 s the import fails with `Import step '<phase>' did not finish within 60 s` and the placeholder is removed. The copy into the project scales with the file size and has no limit; it is reported while it runs and through its copy notice. The thumbnail and its cache are optional: after 15 s the import finishes without a thumbnail (the phase is listed in `gaveUp`) and a thumbnail that arrives later is filled into the same media entry, never a second one and never over an existing thumbnail (`importWaiting.ts`). Only `importFile` makes thumbnails during the import; the batch, picker and handle paths skip that step.

**Deduplication:** For a single import, matching names and sizes identify candidates. The editor skips a duplicate only after matching the File object, a complete digest or the bytes themselves.

**Batch processing:** When importing multiple files, up to 3 files are processed in parallel.

If a project-local `Raw/` copy is created, that copy becomes the canonical source for the imported asset. The store promotes the copied handle, and reloads and exports use the project copy.

Besides the **Copy media to project folder** setting, a file is copied when its link would not survive a reload: it has no reopenable location (`<input>` picks), or the browser cannot store file handles (WebKit: Safari on iPhone, iPad and Mac). A notice shows the copied size and remaining browser storage, reports failed copies instead of dropping them silently, and offers to keep future imports linked (see [Project Persistence](./Project-Persistence.md)).

**How the copy is stored.** In a project kept in browser storage or a folder (the repository), the picked `File` itself is handed to the project storage worker; the main thread never reads its bytes. The worker hashes it once (native SHA-256 up to 128 MB, a streaming hash above, so a multi-GB recording never needs a whole-file buffer), then reads, checks and writes it in 4 MB slices and confirms the write by the stored length on the same file. This length-only confirmation and the session trust apply to media copies into `Raw/` only: a copy the worker wrote in the session is not re-read by later checks (saving its manifest, opening the copy, switching the media to it); they only confirm it is still there with its length, and the next session's full verification catches byte damage. Every other artifact (proxies, thumbnails, transcripts, also in desktop folder projects) is still read back and re-hashed after its write and on every check. At most two whole-file hash or store jobs run in the worker at once; further ones wait for a slot, so several background copies never hold more than two file buffers. Before, the main thread hashed the file in JavaScript, sent it as 256 KB acknowledged messages and the copy was read back and re-hashed four times: a 30 MB phone recording took 8.2 s, now about 1.3 s (`window.__MS_MEDIA_IMPORT__`, `copy_*` phases).

**Background copies.** `importFile(file, parent, { copyInBackground: true })` (all phone imports) resolves once metadata and thumbnail are ready; the media start on the original `File` with `projectCopy: 'copying'` (runtime only, never saved). The copy is announced in the copy notice while it runs and the page asks before it is left; a notice that ends with only successful background copies is cleared at once instead of showing **Copied into project** (`isQuietProjectMediaCopyNotice`), because that toast covered the Library rows and source-sheet controls tapped next. Durability copies, linked files and failures still show. The notice passes taps on its text through; only its buttons take them. When the copy is durable the media switch to the project copy: `file`, `projectPath` and the promoted handle, then the primary URL (created only after the switch is recorded; the old one is retired with its grace period, so playing elements rebuild from the new one). `projectPath` is a resolver field saved as the workspace view `codec/resolvers/<media key>`, not in a content revision; whatever content the switch changes is a `background` revision, never an Undo step, and Undo/Redo activation reads `projectPath` from the views, so a recorded switch survives them.

- **Waiting for the project.** The switch waits instead of failing while the project refuses writes only for now: a multi-file phone import keeps one "Add media" batch open until every file is imported and placed, and that batch owns the media until it commits (`ProjectTransactionCoordinator.isEntityOpen`), and Undo/Redo activation or a handover refuses writes while it runs (`isSwitching`). Both notify the coordinator's listeners when they end. Every other `ownership` refusal (a read-only tab, a failed storage worker, an editor out of sync with its project) lasts as long as the project is open: the switch fails, sets `projectCopy: 'failed'` and is reported in the notice instead of waiting forever.
- **Saved before it counts.** The copy stays pending in the notice (status and unload guard on) until the project path is saved: the switch awaits `flushEditorRepositoryViews`, and a failed view write (for example a full browser storage right after a large copy) is reported as a failed copy.
- **Undo, Redo, delete, cancel.** Media removed by Undo or a delete when the copy finishes leave the copy unused in the notice; if Undo/Redo brings them back without a project path, the switch is recorded then and their timeline clips, restored without a runtime file, are rebound to the copy (`restoreLinkedTimelineMedia`), so they play without a reload. A copy whose "Add media" batch was cancelled (its media never reached a committed revision) is unused and the wait ends.
- **Project switches.** `openEditorRepository` and `closeEditorRepository`, which every open, create, duplicate, archive import and close goes through, first wait for all pending copies (`projectSwitchCopyWait.ts`) and show **Finishing the copy into the current project** with the files and bytes left on the blocking load screen. The bytes left come from the storage worker, which reports how far its hash and write passes read (`request-progress` messages, at most four a second; a file counts half when hashed and whole when written). The switch to the copy is therefore recorded in the project that imported the media, not dropped by the project change. The wait always has a way out: the caller's Cancel (an archive import passes its `AbortSignal`) ends it with an `AbortError` and the copy keeps running in the open project; after 8 s the load screen offers **Continue without it** (desktop load toast and phone loading view, with the line "Media not copied yet must be picked again in this project"). Continuing reports each unfinished copy as **Copy into project interrupted** and goes on with the switch; the project's `media-copy/pending` note stays, so reopening that project names the files again. A copy that never settles (storage that does not answer, a transaction that never ends) therefore cannot hold the editor on the load screen until a reload.
- **Killed tabs.** Android never fires `beforeunload` for a discarded or swiped-away tab, and the media were saved before their copy was durable. A running copy is therefore noted in the project as the workspace view `media-copy/pending` (`pendingProjectCopyMarker.ts`) and removed once it settles. On the next open, media still noted that have no project path are reported as **Copy into project interrupted** (pick them again; re-picking the same file repairs them through the missing-source re-import), and the note is cleared. Only the tab that writes the project keeps, reads and clears the note. The workspace is shared by every tab of the browser, so a read-only tab of the same project sees the writer's note while that copy is still running, and it neither reports nor clears it; the writer lock is released only after the writer's copies finished, so a note the writer finds on open belongs to a page that closed.
- **Same names.** Copies with the same requested Raw name run one after another (`copyRepositoryRaw`), so two different phone files both named `video.mp4` land as `video.mp4` and its hashed name, and identical bytes share one stored file. A compare-and-set lost to a writer outside that queue is checked once more before the copy fails.
- **Unused copies.** A copy whose media were replaced meanwhile, whose import failed after the copy started (also on `importFile`'s replaced-placeholder path), or whose project closed changes nothing and is settled as unused (logged, not counted as copied); the file stays in `Raw/` because identical bytes may be shared with other media.

Code: `src/stores/mediaStore/slices/fileImport/backgroundProjectCopy.ts`, tests `backgroundProjectCopy`, `backgroundProjectCopyHistory`, `backgroundProjectCopyImportFile`, `projectSwitchPendingMediaCopies`, `projectSwitchContinueAction`, `projectMediaCopyStorage`, `repositoryRawNameRace`. Desktop imports keep waiting for the copy as before.

Signal imports use the universal import orchestrator. CSV files emit `table`, `metadata`, and `binary` refs; unknown files emit `binary` and `metadata` refs. When a project is open, their binary artifacts are persisted content-addressed under `Cache/artifacts/` and referenced from `project.json`. Without an open File System Access project, the same artifact store persists bytes in IndexedDB so SignalAssets are not metadata-only session objects.

### File System Access API
When supported (Chrome/Edge):
- Native file picker via `showOpenFilePicker`
- Persistent file handles stored in IndexedDB
- Path information preserved
- Handles from drag-and-drop also captured when available
- If the same media is also copied into the project `Raw/` folder, that project copy is preferred on reload

### Large File Handling
| Size | Behavior |
|------|----------|
| < 500MB | Full thumbnails generated |
| > 500MB | Thumbnail generation skipped |

### Solid and Text Items
Solid and text items that older projects keep in their **Solids** and **Text** folders still work: drag them onto the timeline to make clips. New solids and texts are added on the timeline (right-click empty space on a video track → **Add Layer**); a solid item's color opens in the Solid Settings dialog. See [Text Clips](./Text-Clips.md).

## Import errors

An import whose media item is removed or replaced while it runs (or that is cancelled) ends with an `AbortError`; it is logged as `Import stopped: <file>` at info level and not counted as an import failure. Only real failures log `Import failed: <file>` as an error.

Repeated import requests while the native file picker is open are ignored. Only the original request receives the selected files; cancellation and errors release the picker guard for the next request.

## Project integration

### Auto-Save
Media references are saved with the project file, while IndexedDB keeps the handle cache and other reload helpers:
- File metadata (name, type, dimensions, duration, codec, etc.)
- File handles (for reload on next session)
- Folder structure
- Media Panel view mode, Board viewport, Board folder group offsets, and Board slot order
- Composition state with timeline data
- Text, solid, mesh, camera, light, 3D-effector, math-scene, and motion-shape items saved in project data
- When present, `projectPath` points at the copied `Raw/<name>` file and is used for automatic relinking

### Restoration
On project load:
- Project-local `Raw/` copies are tried first and become the canonical source when available
- Media metadata restored from IndexedDB and project JSON
- File handles used to restore file access when no `Raw/` copy is available
- Thumbnails restored from `Cache/thumbnails` by file hash
- Existing proxies detected automatically
- Existing transcripts and analysis data loaded from the project folder
- Dead blob/object URLs are regenerated for available files
- If a retained `File` object is still present, image/video thumbnails are rebuilt when needed after refresh
- Project load is marked ready after relink and UI hydration; thumbnail, metadata, proxy, transcript, and analysis cache checks continue in an idle window so preview playback after refresh is not blocked by media-panel cache work.
- Folder structure, expansion state, dock layout, and per-composition view state restored

### Media File IDs
- Each media has a unique timestamp-based ID
- Clips reference media by `mediaFileId`
- Survives project reload
- Proxies and thumbnails share a [storage key](./Proxy-Internals.md#storage). A sampled fingerprint alone never authorizes sharing between imports.
- When a linked original has a stored SHA-256 proof, reopening checks the complete file in the storage worker. The same file handle with unchanged size, name and modification time can reuse a successful check. The first open of an older project can take longer. Without a proof the editor checks available size, fingerprint and duration information.

## Media relinking

### Relink Dialog
When media files lose access (e.g., after browser restart):
1. **Automatic detection** - Panel shows "Relink (N)" button when files need reload
2. **Relink dialog** - Click the button to open the relink interface
3. Files dimmed in list with `no-file` styling when unavailable

### Reload Strategy
Files are reloaded in priority order:
1. **Project RAW folder** - If the asset was copied into the project and the project is open
2. **Project folder scan** - Recursively scans the opened project folder and all subfolders, keeping `Raw/` matches first when duplicate names exist
3. **Stored file handle** - Re-access the original file location, including permission re-checks

On project load and in the Relink dialog, missing files are matched case-insensitively by expected filenames. Recursive scans preserve relative subfolder paths and all duplicate basenames; path suffixes disambiguate matches such as `Folder A/1.mp4` versus `Folder B/1.mp4`. A basename-only collision stays unresolved for manual selection instead of silently linking the wrong file. Sequence assets match their frame filenames (`.glb`, `.ply`, `.splat`) instead of the media-panel display name.

Premiere-linked sources participate in the same scan. Relinking an attached proxy stores it separately from the unavailable original, and source selection can switch between them without changing timeline clip identity or creating duplicate media items.

### Reconnect by importing again
Importing a file (file input, drop, picker, or handle import) whose name matches a disconnected media item reconnects that item, and every disconnected duplicate of the same source, instead of adding another media entry. Automatic repair requires a complete match. If the editor cannot verify the original, it imports a separate item. Use Relink to choose a replacement yourself. Items no clip currently uses count as disconnected here too. This covers files imported without a persistent browser handle, which go offline after a reload in projects without a project folder.

### Double-Click Reload
Double-clicking a file that has lost access triggers a single-file reload attempt with permission request.

### Visual Indicators
| State | Appearance |
|-------|------------|
| File missing/needs reload | Row dimmed, `no-file` class |
| File importing | `importing` class with loading state |
| Proxy available | Blue "P" badge |
