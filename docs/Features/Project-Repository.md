# Project repository and history

For developers and agents. User docs: [Projects and saving](./Project-Persistence.md) and [Undo and versions](./Project-History.md). Storage backends, folder access, archives and the save status: [Projects: inside](./Project-Internals.md).

## Architecture

The project repository stores content and undo history together. Every completed edit becomes an immutable revision; Undo and Redo move between revisions. Editing an earlier revision starts a branch and keeps the previous one.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 210" role="img" aria-label="An edit in the editor becomes a logical revision in the transaction coordinator at once. The storage worker later writes its records into a segment and publishes a commit file that names the new head. Workspace views go to their own slots beside the commits.">
<rect class="docs-diagram-lane" x="10" y="20" width="140" height="60" rx="6" />
<text x="80" y="46" text-anchor="middle">Edit in a</text>
<text x="80" y="66" text-anchor="middle">store action</text>
<line x1="150" y1="50" x2="190" y2="50" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="190" y="20" width="170" height="60" rx="6" />
<text x="275" y="46" text-anchor="middle">Coordinator:</text>
<text x="275" y="66" text-anchor="middle">revision, at once</text>
<line x1="360" y1="50" x2="400" y2="50" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4" />
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="400" y="20" width="150" height="60" rx="6" />
<text x="475" y="46" text-anchor="middle">Storage worker:</text>
<text x="475" y="66" text-anchor="middle">later, in order</text>
<line x1="475" y1="80" x2="475" y2="110" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="300" y="110" width="110" height="40" rx="6" />
<text x="355" y="135" text-anchor="middle">segments/</text>
<rect class="docs-diagram-clip" x="420" y="110" width="110" height="40" rx="6" />
<text x="475" y="135" text-anchor="middle">commits/</text>
<rect class="docs-diagram-clip" x="540" y="110" width="110" height="40" rx="6" />
<text x="595" y="135" text-anchor="middle">views/</text>
<line x1="355" y1="110" x2="595" y2="110" stroke="currentColor" stroke-width="2" />
<text x="475" y="185" text-anchor="middle" class="docs-diagram-muted">records first, the commit file last</text>
</svg>
<figcaption>An edit is visible at once; the worker confirms it on disk later. The commit file is always written last.</figcaption>
</figure>

### Saving and recovery

An edit becomes visible synchronously; hashing and filesystem publication run asynchronously through the storage worker (`src/workers/projectStorage.worker.ts`). A logical edit is not a disk acknowledgement: the save status tells pending, confirmed and failed operations apart, and failed writes stay pending for retry. **Ctrl/Cmd+S** waits for the current content operation, the history cursor and captured workspace changes to reach storage. Saving creates no named version; a named version points to a chosen revision and stays available after later edits.

Clip-value and keyframe drags keep their intermediate values in the live timeline. An owned gesture reserves the affected clip aggregates and keeps only their original immutable values; it does not encode every pointer sample. Release encodes the final state and saves one revision; cancelling restores the initial values without saving samples, and unrelated clip edits stay independent. Structural edits within the same gesture flush the current preview before taking the normal mutation path.

**Media reads during saves.** Within one storage session, overlapping requests for the same blob hash, length and MIME type share one verified read. At most two whole-blob reads run at once. Saves go directly to the worker. Cancelling one consumer leaves any others running. A later request checks the blob again under the usual verification rules.

**Group commit.** Rapid edit series (AI agents, scripts, fast slider commits) are published together. While a publication is in flight, later revisions wait in order; the next write takes the backlog of consecutive revisions, up to 32 revisions or 4 MiB (`GROUP_COMMIT_MAX_REVISIONS`, `GROUP_COMMIT_MAX_BYTES`, `ProjectTransactionCoordinator.ts`), into one publication. Every revision keeps its own record, parent link and Undo step; only the per-publication cost (segment write and its size check, validation, both head checks) is shared. A batch ends after a revision that writes a checkpoint. A failed batch is retried as the identical batch.

**Bounded queue.** The pending queue is bounded (32 MiB, `REPOSITORY_LIMITS.queueBytes`). If persistence cannot keep up or fails for too long, further content edits stop before the bound is exceeded. Permission, quota and I/O failures do not advance the confirmed save position. Save retries a failed coordinator queue before capturing further workspace changes, also when the queue is almost full. A transient owner, discovery or preparation failure before a physical publication was prepared can be retried and does not poison the writer; sequence, ownership, immutable-file verification and unique-head checks still run on retry.

**Head checks.** Filesystem head checks discover the commit folder freshly right before the commit file is written (inside the folder backend's write queue) and again after the publication; backends without that built-in check also discover it before preparing the publication. Each discovery enumerates the folder once and pages through a bounded filename snapshot. Independent checks do not reuse an earlier discovery, so external commits stay detectable. Snapshots expire, and folders over the memory budget use bounded rescans.

**Switching.** Project switching flushes the old session first. The destination is prepared before activation, and a failed handoff leaves the old project available. Asynchronous results keep their original repository, session and source identity; an old job cannot attach its result to a newly opened project.

### Transactions and Undo steps

**One user action is one Undo step.** An import is one step: its placeholder (`isImporting`, not yet in the project) is runtime state the media adapter leaves out and that Undo, Redo and remote edits keep while the import runs; the media enter the project when the import finishes, so one Ctrl+Z removes them whole. The write phases of one async action (`captureEditorAsyncMutation`) carry one source `action:<id>` and, like an assistant request's revisions, consecutive ones form one Undo/Redo step: several files dropped or picked at once are one step, a phone pick passes `undoStep` to each `importFile`. Every store action lands as one revision named after it, so the history store's `captureSnapshot` has nothing to do in a repository session. A content write outside every action, transaction and background write (after an await, from a timer, or a direct `setState` from a service) would become its own revision `Modify <domain>`. The runtime logs such a write once per caller with its fields (`EditorMutation`, `transaction/editorUnscopedWrites.ts`); production builds send it once per caller as the diagnostic `editor_unscoped_write` (domain, field names and code location, never values). The caller is the frame below the setter the write entered through, found with `Error.captureStackTrace` and the store's setters as cut points, so it holds in minified builds; `extra.frames` adds six more frames as `chunk:line:column`. Browsers without `captureStackTrace` (Firefox, Safari) write frames as `name@place`; they are read as well, and the cut there goes by the setters' function names, which a minified build keeps in `function.name` and the stack alike, so no report says `unknown caller`. Whether a write is content is decided against what it would store (`storedEntityOf` in `domainMutationAdapter.ts`): the repository's own additions to a saved entity (the verified source proof `$sourceIdentity`, `$resultBindings`) are no change, so a runtime-only write (a thumbnail, a copy status) to verified media stays runtime-only.

- Waveform and spectrogram results, the source switch around an export, restoring the saved source choice and a recording's corrected duration are background writes. Choosing or linking a media source runs as one batch (`linkedMediaSources.ts`).
- Jobs an import only starts (thumbnail, waveform, audio proxy, proxy queue) run on the plain store via `unboundEditorAsyncStore` and write background revisions, so a result after the importing action committed neither throws `AbortError` nor is dropped.
- A service command with several writes runs as one named action (`runEditorAction`: color grade commands, data levels, the editable terrain HUD).
- An async action whose result arrives in phases after awaits runs them through `runEditorAsyncAction` (`transaction/editorTransactionBinding.ts`): the phases form one revision that opens with the first phase and commits when the action ends; importing rendered media is one of the phases (bake audio edits, remove silence, soften transients, room tone, sync via audio, create a subcomposition, depth bake). Loading results stay background writes (`runLate`). Baking a video region writes only runtime status.
- Undo and loading restore clip links for every clip kind, including a solid or text clip linked to an audio clip.

**Drags.** A fade drag opens its step when the handle is pressed, before the first change (`historyStore/historyDragStep.ts`: an explicit gesture in a repository session, a history batch without one), also for a finger and for the volume effect an audio fade adds. A lost window ends the drag like a release. Trim and move write once at release. A gesture's input owner stays current for the whole native event dispatch, including microtasks between listeners, so a slider or drag started from a React handler is one gesture. A history `startBatch` during a running editor transaction joins it (`transaction/editorGestureOwnership.ts`). The reverse holds too: when a store action's own `startBatch` opens the input gesture (a split from a tap or a shortcut), the action's later direct writes join that gesture like the actions nested in it, instead of opening a second transaction over clips the gesture already holds (`ensureScopeToken` in `transaction/editorMutationRuntime.ts`; in 3.9.0 a split of a clip with a transition failed with "belongs to another transaction" while the split itself was kept). The ownership error names the transaction that holds the entity.

**System revisions.** Media verification after an import (source `source-identity`), late results of import and source jobs (`background`) and persisted job results (`artifact`) are written by the editor itself. Undo and Redo step over them and keep what they recorded; a background commit never cancels a running Undo or Redo and does not take away Redo. The History panel still lists them. Planner: `transaction/historyNavigationPlan.ts`; background writers wait with `coordinator.whenNavigationIdle()`.

**View fields.** What the repository stores per device (`workspace` in the field classification) never comes back through Undo or Redo, and changing it alone is no Undo step: track heights, zoom and scroll, the panel layout, open media folders, the FlashBoard prompt draft, the chosen export preset and batch job, and a track's record arm, input monitoring, input device and meter mode (`TRACK_AUDIO_WORKSPACE_FIELDS`). Selections come back with the edit. In a repository session, activating an undone revision keeps the current track heights on screen (`editorProjectionActivation.ts`); without a repository, snapshot restore drops the same fields (`historyStore/historyViewState.ts`, track fields from `ProjectTrackFields` in `domains/trackViewFields.ts`) and `useGlobalHistory` records no step for them.

**Assistant requests.** Consecutive revisions from one AI assistant request (source `agent-request:<id>`) form one Undo step, however many tool calls it makes; a user revision in between splits it. A tool call is one transaction of its request, also when it writes after an await: the tool captures it before its first await (`captureToolTransaction`) and runs each later write phase through it; async store actions such as `addTextClip`, `addCompClip`, `addCaptionClip` or media deletion capture their caller's transaction the same way. Nothing else joins a tool's transaction: a background result, a timer or a user edit during the await keeps its own revision, and a second tool running meanwhile keeps its own step. Inside `executeBatch` and editor streams every step's writes join the batch. A tool write after its transaction closed (a timed-out tool that kept going) is its own assistant step and never joins a user's open sheet or gesture. A captured binding writes only into the project open at capture time: after another project opened, a later write is refused (`AbortError`) and a late result is dropped. A Codex Direct request passes its request id with every tool call, so the whole request is one step.

**Background writes.** Late job results (proxy generation, clip analysis, scene descriptions) are background revisions that never form an Undo step, also when they arrive inside a store action that started during a sheet's or a batch's await: the innermost transaction entered decides. A background write begins its transaction only with its first content change, so progress and loading flags open and commit nothing. While the project cannot take writes (read-only, storage failure, Undo/Redo activation, handoff) a content result still updates the editor, is not saved and is logged (`EditorMutation`).

**Rollback.** A failing tool, a cancelled phone sheet or a cancelled drag takes back only its own writes. The runtime keeps one rollback entry per run of its own writes to a field, reverts the items each entry changed and keeps what other transactions changed in the same fields meanwhile, so store and repository stay identical (`transaction/editorRollbackMerge.ts`). Lists of `{ id }` items, Maps, Sets, lists of unique values and plain records are reverted per item or key; in an item another write replaced since, only the keys this write changed return; an item another write removed stays removed; a pure reorder is taken back when nobody reordered since. Where a revert is ambiguous the later value stays and the conflict is logged (`EditorRollback`).

**Dangling list entries.** Opening leaves out an entry of a composition's track or clip list (or any other membership list) whose object is gone. The editor says "Project repaired: …", the log warns, and production diagnostics get only the kinds of list and object. Opening writes nothing, so every participant of a shared project opens the same state; the next change of that list stores it without the entry. Clips that still name a missing track stay as stored.

### Content, workspace and journals

| Data | Storage | Undo |
|---|---|---|
| clips, effects, keyframes | versioned content | restored |
| playhead, zoom, layout | view slots | kept apart |
| chat, job events | append-only journals | never erased |
| originals, results | blobs with manifests | by reference |
| handles, decoders, GPU | runtime caches | never saved |

Versioned content also covers tracks, compositions, masks, audio edits, documents, graphs and tracking results; view slots also hold scroll and active tabs; journals also provider requests and execution evidence; runtime caches also media elements and workers. Each composition owns its canonical timeline and master audio state; the visible timeline is a projection of it, and switching compositions creates no competing copy. Checkout loads a selected revision asynchronously, then activates its domains and rebinds runtime resources behind a publication barrier, so rendering and audio see the same content generation; a failed activation restores the previous state. Selection is pruned when its target no longer exists.

### Repository layout

```text
Project/
  project.msrepo.json        format, repository id, content lineage
  .masterselects/
    commits/                 small commit manifests, one per publication
    segments/                immutable records, at most 4 MiB each
    artifacts/               content-addressed blobs (embedded originals)
    artifact-manifests/      immutable artifact metadata
    views/<workspace>/       workspace view slots
    cache/startup/           disposable startup cache (slots a and b)
    imports/<import>/        markers of archive and legacy imports
    transport/               descriptor copies, backup and source transports
    backup-sources/          sources of incremental backups
    local/project-path.txt   this computer's path of the folder, never archived
  Raw/                       media copied into the project
  Proxy/, Cache/, ...        regenerable media caches
```

The same format serves File System Access folders, OPFS, the IndexedDB fallback and the Native Helper. The folder backend refuses any write outside `project.msrepo.json`, `archive-manifest.json`, the startup cache slots and the `.masterselects/` folders above with code `permission` ("Repository writes cannot mutate original source paths", `backends/directoryBackend.ts`); `local/project-path.txt` is written beside the repository and never read as project data (`projectPathFile.ts`). `.msproj` is an explicit archive and is not rewritten after each edit.

Records contain direct references to their dependencies: hash, segment, byte offset and length. Relocating a record during archive creation keeps its canonical hash. A commit manifest publishes completed records and the new heads only after the required bytes are written. Records are limited to 1 MiB and segments to 4 MiB (`REPOSITORY_LIMITS`); larger values are split into bounded structural blocks, so a small clip edit does not serialize every clip. Large redo-preference maps use bounded immutable blocks too, reachable through the navigation head; sessions read both inline and blocked cursors.

**Checkpoints** live in the immutable segments and map entity IDs to existing records; they duplicate no media. New revisions link their checkpoint directly. The interval is 128 content revisions or 4 MiB of changes, and its counters survive reopening. Loading a revision uses its own branch's checkpoint plus later changes, also when another branch has a newer checkpoint.

**Startup cache.** Saving writes a bounded cache into `.masterselects/cache/startup/`. Two alternating slots and a browser-local checksum attestation keep an interrupted write from replacing the last complete cache. It is refreshed at save and flush boundaries, never for drag samples, and unchanged saves do not rewrite it. A writable open that had to validate history beyond the cache writes it right after opening. Histories shorter than 16 operations (`STARTUP_CACHE_MIN_OPERATIONS`) get no new cache, because full validation costs about as much; a short project that already has one keeps refreshing it. Opening uses the cache when the same browser and location keep its attestation and every validated history file still has the same size and modification time. Current entity records keep SHA-256 validation when read; publications after the snapshot are validated and applied. A changed or missing file, a damaged cache, a lost browser index or a fork at older ancestry falls back to full validation, as do backends without file modification identities. The cache is disposable: not a backup, not an archive.

**New projects** get one save point: the first revision, journals and workspace views go to the worker together and are confirmed by a single flush, and the editor activates the workspace it just wrote.

**Workspace views** use two bounded slots per view key under `.masterselects/views/<workspace>/`, so playback and scrolling append no content commits, and an interrupted update keeps its last valid value. A browser keeps one workspace id across tabs and reloads. Keys a workspace never stored fall back to the most recently written value of another workspace of the same repository until that workspace's own next write. Each slot stores `updatedAt`, because the Native Helper reports no file times; older slots fall back to the file time, and equal times pick the lowest workspace id. The project workspace shape always comes from one workspace and is published after its parts; if an interrupted save published an incomplete shape, opening uses the previous complete slot.

**Scratch recovery.** The per-browser scratch workspace (`repository-scratch/<workspace id>`) keeps edits made while no project is open. A project open, create or Save As cancels a scratch open that is still queued or reading; one that is creating its repository or activating the editor finishes first. If the project open then fails, the scratch workspace opens again.

### Ownership and the local index

One writer owns a repository location at a time. Browser storage uses shared browser locks and location identity; the Native Helper also owns an operating-system lock and validates the expected previous commit. A location owned elsewhere opens read-only, and read-only navigation never publishes.

**Tabs of one browser** (`tabs/tabSeats.ts`). The writing tab opens a `WriterSeat` on the Web Lock `ms.repository.tabs:<repository>:<location>`; another tab of the same project joins it as a `FollowerSeat` and edits through it: storage, journal, view and flush calls travel to the writer, while layout, selection and playhead stay per tab. The lock decides who writes next when the writing tab closes, crashes or opens another project: a waiting follower takes over and becomes the writer. A follower that cannot take over and has had no writer for 4 s (another editor holds the project) becomes read-only. Tabs with another `TAB_PROTOCOL` (a different editor version after a release) do not join: the later one opens read-only. Save permanently refuses while followers are attached.

**Writer handover** between tabs (`lifecycle/writerHandover.ts`, bound to the editor in `lifecycle/editorWriterHandover.ts`) runs over the `ms.repository.writer-handover` BroadcastChannel: a read-only tab asks `who` writes, the writer answers with its tab id, start time and visibility; a `release` request makes the writer acknowledge (`releasing`), flush, reopen its own project read-only so its worker drops `ms.repository.writer:<id>`, and confirm (`released`) or report the failure (`refused`). The requester then reopens through the normal lifecycle. Without an acknowledgement within 2.5 s it inspects `navigator.locks.query()`: a held lock is reported as an unresponsive writer, a free lock is taken. Every failed step stays visible in the toolbar and is logged as a warning. The writer announces every saved revision on the same channel; a read-only tab showing an older revision offers **Reload**. While a handover or reload runs, the toolbar buttons stay focusable (`aria-disabled`), and focus moves to the save status when the focused button disappears.

**The IndexedDB index** is derived metadata for revision, branch and named-version queries; repository records stay authoritative. Completed commit indexes survive a reload; missing or interrupted index builds are replayed before being marked complete. Commit paths are discovered in one paged scan per opening, independent commit manifests use bounded parallel reads, and recovery reuses directory handles within the session while reading record bytes freshly. Index loss changes no format and rewrites no confirmed history. Queries and the History panel are paginated; keyboard navigation addresses logical rows outside the rendered page, and in-memory cache limits never truncate on-disk history.

### Media and immutable artifacts

A full content hash identifies a source version; the size-plus-first-2-MiB fingerprint is only a lookup hint. Replacing a source creates a new source version and never reinterprets old revisions. Blob identity and artifact-manifest identity are separate: equal bytes can be reused by manifests with different metadata or source bindings, and an older revision's reference keeps its meaning when later analysis adds metadata.

Transcript and analysis saves wait for verification of the original when its full hash is not available yet. A missing or changed source fails the save explicitly instead of saving an empty source binding. Existing artifacts without a source binding are preserved and reported in `RepositoryArtifacts` diagnostics; recover them against the confirmed original, never by attaching them to a relinked source.

Media artifacts are hydrated after the session becomes active; a lookup before activation is not a completed hydration. Hydration caches belong to their session, so late reads from a previous project cannot fill the new project's media, even with equal media IDs. Transcript reads, writes and deletion use the active repository on every backend. Retention accounts for all retained branches, named versions and journals; cleanup never removes another project's assets or bytes a confirmed revision still references.

### Legacy import and transport

Opening an old-format project (a `.msproj` package or a folder with `project.json`) converts it in place without prompts: `project.msrepo.json` and `.masterselects/` are added to the same folder, and every existing file stays byte-identical. Import reads the old files as an explicit, read-only source and never saves back into them. Project data, sidecars, documents and referenced artifacts are copied into the repository with their original bytes and provenance.

Media, proxies, renders and caches stay where they are, linked through the project-folder source root, which always resolves to the open project folder: no extra permission, and moving the whole folder keeps them linked. A folder an earlier version converted into a separate `<name> (converted)` folder asks once: open that project, or convert this folder in place. Reopening rebinds audio, video and image clips as runtime data, including nested compositions and locked tracks, without creating an edit.

**Opening sources.** The editor checks saved file locations across the whole library in the background. The reconnect dialog waits for the results so you can locate missing files together. For external files, the check reads file metadata only. The preview, playback and Source Monitor open the files they use. Restoring or relinking a file does not schedule a full hash. Operations that require a verified source identity can still compute it on demand. Automatic opens use saved handles and paths without fingerprint or duration probes; only failed access (including an empty original) marks a source offline. Explicit relinks keep their validation. A validated source remembers its physical handle with size, timestamp, name, fingerprint and parsed duration, so reopening the same unchanged handle needs no byte scan; these caches are derived metadata, not source identity.

**Conversion cost.** The source-change proof hashes the package and sidecars completely but linked media only by path and size, so projects with hundreds of gigabytes of footage convert in seconds. Packages keep their physical layout: raw media sit directly in the media folder, caches in its `.masterselects-cache/` folder and documents at the project root (`core/projectPackage.ts`). Listing the old folder walks it once per pass and never includes the repository's own `.masterselects/`. Opening a finished conversion never imports it again. An interrupted in-place conversion restarts automatically on the next open, also when the old files changed in between; an attempt that already published its commit opens as it is. A separate conversion folder resumes when the same original is converted into it again; opening that half-converted folder directly reports that the conversion did not finish. Regenerable caches (proxy frames, audio proxies, thumbnails, waveforms, backups) stay usable in place but are not proven file by file. A damaged sidecar JSON or an unreadable `project.autosave.json` keeps its bytes and is recorded in the import provenance instead of stopping the conversion.

**Honest history.** Older per-clip keyframes may carry a redundant `clipId`, which import checks against the containing clip. Missing artifact references in archived analysis or journals are recorded as unresolved evidence and do not prevent opening; dependencies the current project needs stay mandatory. Missing legacy waveform-cache bindings are cleared for regeneration. A snapshot without the composition or source context to rebuild it keeps its raw evidence without invented context, and import cannot recover media bytes the source no longer has.

**Archives and copies.** Archive scopes are the current state, named versions, selected branches and full history; export walks the dependencies of the scope and rewrites physical record locations. A current-state archive reopens without the source's index or previous chain. The writer streams ZIP64 where needed ([Archives](./Project-Internals.md#archives)). Duplicates get a new repository identity and keep the content lineage. Incremental backups mirror the source's records and identity; opening a completed backup creates a separate editable copy. A raw filesystem copy with an existing identity must be treated as a restore or given a new copy identity before independent editing.

**Derived artifacts at recovery.** Recovery still treats commits, segments and the descriptor strictly: a damaged one is not accepted, the commit stays as retained publication with a warning, and the head stays at the last complete commit. A blob whose artifact manifest marks it reproducible (`retention` `reproducible-cache` or `temporary`: thumbnails, waveform pyramids, caches) is different: missing or short, it counts as absent, recovery logs a warning and the commit stays valid; the artifact is made again when needed. Storing the same content again replaces a short leftover (content-addressed: another length can never be that blob), and a write of a new artifact file that ended short (`Write did not complete`) removes its file. Blobs a manifest marks `required` (media copies, paid AI results) stay required.

**New project in a used folder.** `prepareNewRepository` refuses a folder that already holds a project (`project.msrepo.json`, a checked descriptor copy, `project.json` or a `.msproj`), and also one whose `.masterselects/commits/` still holds saved history while `project.msrepo.json` is gone: the first save of a new project there would find that history as a foreign head and fail with `Repository head changed before publication` at every retry. The person reads `ORPHANED_PROJECT_HISTORY_MESSAGE` and chooses an empty folder; caches alone do not block a folder.

### Folder projects on phones

On Android a project folder is a SAF document provider: every handle call (look up, snapshot, read, open a stream, close) is a round trip of 20 to 100+ ms instead of about 1 ms. What counts is the number of calls that run one after another. `tests/unit/folderBackendOperationBudget.test.ts` runs the real preparation, lifecycle and storage worker against a counting in-memory folder and fails when these grow:

| Scenario | Sequential calls | All calls |
|---|---|---|
| create | 38 | 49 |
| edit + save | 19 | 19 |
| open (empty or 3 clips) | 19 | 38 |
| save unchanged, close | 0 | 0 |

How (`backends/directoryFileCache.ts` documents each safety argument):

- **Session caches.** File and folder handles resolve once per session. Segment, commit and descriptor files are write-once, so their bytes are read once and records are sliced from memory; readers still verify every hash. Empty files are never cached. View slots are served from memory only from this workspace's own write and only while it holds the writer locks.
- **Size checks instead of read-back.** After `close()` the backend checks the stored length through the same handle. Crash safety is unchanged: the commit file is written last, and recovery hashes every segment against its commit and every commit against its successor.
- **Torn commit files.** A paused folder can fail a write and its cleanup, leaving an empty or unparsable commit file. No valid chain references it, because a successor is written only after its predecessor verified. Recovery skips it (`TornCommitFileError`, `persistence/publication.ts`). A commit file this session failed to write is removed by the writer's next head check inside the write queue; a failed removal is logged and retried, never blocking a save. An empty commit file this session did not write is only skipped and logged, never deleted: it may be a sync placeholder of a cloud folder or another origin's write in progress.
- **No duplicate work, concurrency where order does not matter.** No existence stat before an immutable write, one head discovery less per publication, the descriptor of a new project written once. Recovery reads ahead the segments it validates; folder probes, sibling listings and view parts run together; view slot writes do not wait behind content writes. The startup cache refresh runs after the save returned.

### Open previous version

A saved state that crashes the editor on every open can be left with **Open previous version** on the root error screen (`lifecycle/previousVersion.ts`). The press stores a mark in this browser (`ms.repository.previous-version`: repository id, the newest revision at the first press, steps back) and reloads. On open, `RepositorySession` walks that many parent revisions back and loads that projection (`persistence/previousVersionPin.ts`), so the crashing state is never rendered. Each further press, and **Older** in the toolbar, goes one revision further back, background revisions included.

- **Local project:** works like a stored Undo. The workspace position moves to the older revision and the redo preferences lead back. **Back to latest** opens the newest marked revision; editing continues as a new branch and ends the mark.
- **Shared project:** the older version opens read-only on this device, the room is not connected and the stored position does not move. **Back to latest** removes the mark.
- **Keep this version (shared):** stores a request (`ms.repository.keep-version`), removes the mark and reloads. Once the room is `live`, `services/collab/keepVersion.ts` reads the older revision's entities and `SharedProject.restoreVersion` sends the difference as one ordinary shared edit, *Keep older version (N steps back)*, measured from the newest state everyone has. The request is cleared before sending, so a reload never sends it twice. A commenter is told they cannot keep a version.

### Recovery and writer failures

Browser backends advertise writing only when writable file streams and Web Locks are available. Older WebKit with readable OPFS but no `createWritable` can read repositories without being a writer; scratch recovery rejects that capability before creating a project. The toolbar shows *Preparing recovery…* until a session exists and *Recovery unavailable* after a failure; it never claims a save without a repository session.

Session handoff holds an outer publication barrier across projection activation and writer installation. Layouts may restore geometry during activation or read-only viewing, but cannot create tracks, change track visibility or insert a camera then. Interactive tutorials wait for a writable repository before opening their history batch.

A rejected edit (`RepositoryError` with code `ownership`: read-only tab, activation or handoff in progress) is not applied. When it escapes a UI handler, the global error hooks (`src/services/runtimeDiagnostics.ts`, `src/services/editRejection.ts`) record a `WARN` diagnostic ("Edit not applied: …"), keep it out of crash reporting and show a short "Not applied" notice. Other repository error codes stay errors.

Live journals over 256 KiB use the bounded aggregate representation of imported journals; blocks and mapping pages stay below the record limit. Rejected journal enqueues do not enter the deduplication cache, so the same value can be retried. Worker faults keep their own code and message, and fatal worker errors name the storage phase (startup, opening or ready) and pending protocol operations, never payloads or paths. A dead worker is not silently replaced while it may have pending writes.

## Key files

| Path under `src/services/project/repository/` | Role |
|---|---|
| `domains/` | canonical codecs and field ownership |
| `transaction/` | edits, mutation ownership, receipts, checkout |
| `persistence/`, `segments/`, `backends/` | publication and recovery |
| `workspace/`, `history/`, `index/` | view slots and history queries |
| `artifacts/`, `journal/`, `retention/` | immutable results and retention |
| `import/`, `archive/`, `lifecycle/` | legacy readers, transport, handoff |
| `contracts.ts` | `REPOSITORY_LIMITS`, error codes |
| `RepositorySession.ts` | one open repository |
| `tabs/` | tabs of one browser on one project |

`src/workers/projectStorage.worker.ts` runs the repository I/O. Provider orchestration stays in the private kernel; the editor owns deterministic domain mutations, transaction authorization, runtime restoration and the records they produce.

## Contracts and invariants

- Published records and segments are immutable. The commit file is written last; recovery accepts a head only after hashing its chain.
- One user action, one assistant request or one drag is one Undo step. System revisions are skipped by Undo and Redo and never cancel them.
- Workspace fields never travel with Undo, and changing them alone records no step.
- A failing or cancelled transaction reverts only its own writes; store and repository stay identical.
- A confirmed save position advances only on confirmed bytes. Failures keep edits pending.
- One writer per repository location; other tabs of the same browser and editor version edit through it; read-only sessions never publish.
- Source identity is a full content hash; artifacts never rebind to another source silently.
- Opening never writes, also when it repairs dangling list entries.
- Legacy sources are read-only to import.

## Tests

Targeted files only (`AGENTS.md`):

- Undo steps: `tests/unit/repositoryActionUndo.test.ts` (every listed action: no write outside the action, one revision, one Ctrl+Z restores, Redo brings back), `repositorySystemRevisionUndo.test.ts`, `dragGestureUndo.test.ts`, `undoViewState.test.ts`, `repositoryAsyncMutation.test.ts`, `pasteClipsRepositoryUndo.test.ts`.
- Publication and recovery: `repositoryPersistence.test.ts`, `repositoryGroupCommit.test.ts`, `repositoryPublicationBarrier.test.ts`, `repositoryPublicationCost.test.ts`, `repositoryFolderTornWrites.test.ts`, `repositoryWorkerFailure.test.ts`, `repositoryStartupCache.test.ts`.
- Folders on phones: `folderBackendOperationBudget.test.ts`.
- Navigation and versions: `repositoryNavigationPreferences.test.ts` (14,000 branch choices save and reopen intact), `repositoryPreviousVersion.test.ts`.
- Lists and legacy: `repositoryDanglingMembership.test.ts`, `repositoryLegacyPackageLayout.test.ts`, `repositoryLegacyKeyframes.test.ts`, `repositoryTransport.test.ts`.
- Boundary: `publicRepositoryBoundary.test.ts`, `repositoryEditorBoundary.test.ts`.

## Debugging

### Load phases

Every open, create, Save As, scratch open and explicit save measures its phases (`lifecycle/repositoryLoadTimings.ts`; frame gap, `first_frame_ms` and the report list in `load/projectLoadTelemetry.ts`): queue, prepare, handoff, target, storage_open, session_read, initialize, views, workspace, activation, close_previous, and for saves sync and publish. After an open the measurement runs on to the first painted frame (`first_frame_ms`). The report, with long tasks and the longest main-thread frame gap, is logged (a warning above 5 s), kept on `window.__MS_PROJECT_LOAD__` and sent as the `project_load_phases` event ([Product Analytics](./Product-Analytics.md)). Long phases point at storage or the editor; short phases with a long frame gap point at a screen that did not repaint. `storage_open` includes fetching the worker script, kept as `workerStartMs` ("storage worker start" in the log, not sent): a long `storage_open` with an equally long worker start and no long tasks is a slow network fetch, not storage.

### Logs

- `EditorMutation`: unscoped writes and results that could not be saved.
- `EditorRollback`: ambiguous reverts.
- `RepositoryRecovery`: skipped torn commit files.
- `RepositoryArtifacts`: artifacts without a source binding.
- `RepositoryDirectoryBackend`: removed interrupted commit files and foreign empty ones left in place.
- `RepositoryTabs`: tabs joining, losing or taking over the writer.
- `RepositoryStartupCache`: an unavailable or rejected startup cache.
- The loading indicator reports recovery and activation separately.
