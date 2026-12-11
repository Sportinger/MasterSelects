[Back to The editor window](./UI-Panels.md)

# Menus and settings

The menu bar holds everything about the project as a whole: open and save, settings, panels, output windows and help. The settings themselves sit in one dialog under **Edit → Settings...**.

## The menus

| Menu | Holds |
|---|---|
| **File** | New Project, Open Project, Open Recent, Save now, Duplicate project, Export .msproj archive, Gather project files..., Rename Project, Project Info, Clear All Cache & Reload |
| **Edit** | Copy, Paste, Settings |
| **View** | Panels and Layouts: [Layouts and panels](./UI-Layouts.md) |
| **Output** | New Output Window, Open Output Manager, Active Outputs: [More previews and screens](./Preview-Screens.md) |
| **Info** | Version, About, Documentation, Help, Social, Tutorials, Legal |

| Key | Does |
|---|---|
| **Ctrl+N** | New Project (Chrome and Edge keep it for a new window; use **File → New Project...** there) |
| **Ctrl+O** | Open Project |
| **Ctrl+S** | Save now |
| **Ctrl+Shift+S** | Duplicate project |

## Saving

You do not have to save: every change is written a moment after you make it. **Save now** waits until everything is written. **Project Info** shows whether the last changes are safe, and **History** keeps named versions. More: [Project Persistence](./Project-Persistence.md).

### Where your project is saved

The middle of the top bar always shows the open project's name in bold after the folders that hold it, as far as they are known (the project folder counts as one; a lone folder with the project's own name shows once), and small signs for where it lives: a folder, this browser, the cloud. Point at it, or at **Saved** on the right, and a small window lists every place: **Folder on this device**, **This browser** and **Cloud**, each with its state (Saved, Saving…, No access to the folder, Not connected) and when it was last saved. A place that does not hold this project says **Not here**, so you also see where it is not.

How many folders you see depends on how the project was opened:

- **A folder you picked:** the browser only tells MasterSelects the folder's name, never its full path, not even when you drag or copy the folder in from your file manager. While no path is known, **Add path** sits next to the name. Click it, paste the folder's path once (for example `/home/me/Videos/Shows/Frida Trailer`) and press Enter. Copy the path as text: on Windows Shift+right-click the folder and **Copy as path**, on a Mac Option+Cmd+C, in Linux Files press Ctrl+L and copy the address. You can also paste such a path anywhere in the editor outside a text field: when it ends in the project folder's name, the bar asks "Use … as the project path?". A copied folder itself arrives without its path; then the field opens and says how to copy the path. MasterSelects checks that it is a full path and that it ends in the project folder's name; another name is kept only with **Use anyway**. The last three folders then show in the bar, the whole path in its tooltip and in the window, named **Path as you entered it**, because MasterSelects cannot check it. **Copy path**, **Change** and **Remove** sit next to it. The path is kept in this browser only, never in the project.
- **The path stays with the folder:** once a path is known (entered, pasted or found by the helper), the tab that edits the project also writes it into the project folder, in `.masterselects/local/project-path.txt`: one line of text, for example `/home/me/Videos/Shows/Frida Trailer`. When the folder is opened, in any browser or profile on this computer and after cleared site data, the path is read from there and shows by itself, named **Path as last recorded in this folder**, with **Change** and **Remove** (which also deletes the file). You or a script may write this file by hand; a file that is there is taken without asking. A path whose last folder no longer has the project folder's name (the folder was renamed) is ignored. A moved or copied folder cannot be told apart, so the path may then be out of date. The file stays on this computer: it is not project data, so it does not go to the cloud, to people you share with, into a Gather ZIP or an `.msproj`. If the folder cannot be written, the path stays in this browser and the log says so.
- **Or choose the parent folder:** in the same window, **Choose parent folder** lets you pick a folder above the project once: from then on the names from that folder down show, up to three levels. MasterSelects keeps the folder only when it really holds the project; otherwise it says "This folder does not contain the project." and keeps nothing. You can keep several such folders; the one closest to the project wins. **Forget parent folder** removes it again; nothing on disk changes. Every folder you create, copy or move a project into is remembered as such a folder by itself, so those projects show "place / project" right away.
- **When the MasterSelects helper runs on this computer:** it finds the real path of a picked folder too, and the last three folders show. For this, the tab that writes the project puts a small marker file into the project folder, asks the helper where it is, and deletes it right away (a leftover one is removed the next time the project opens). The helper looks in Downloads, Documents, Videos, Desktop and its project folder, four levels deep; elsewhere the folder-plus sign stays. The path is kept in this browser only, never in the project.

- **In this browser:** there is no folder; the bar shows the name and the browser sign.

When more than one is known, the bar shows the path you entered in this browser first, then the one recorded in the folder, then the helper's path, then the names from a parent folder, then only the folder name.

A chosen parent folder also helps with access: when the browser asks again for a project folder (after a restart, when opening a recent project), it asks once for the parent folder instead, and that answer covers every project inside it. If you refuse, it asks for the project folder as before, and **Allow access** and **Save As** work as they did.

Click **Saved** while it says Saved, or click the project name, and the window stays open; **Save now** sits at its bottom. When **Saved** shows a problem (Save failed, Access paused, Project files missing), its click still does the rescue (try again, allow access, Save As) as before.

## Help

**Info → Help** holds **Chat with dev**, **Leave note** and **Write issue**. The Info button shows **+1** while a reply from the developer is unread. **Info → Tutorials → Workspace Tour** walks you through the editor; **All Tutorials...** lists the step-by-step tutorials (Workspace Basics, Panel Layout, Timeline Basics) with your progress.

## Settings

**Edit → Settings...** has these pages; every control with its default: [Settings and appearance](./Settings.md).

| Page | Holds |
|---|---|
| **General** | copying media into the project, preview resolution, default size of new compositions, the frame rate of the open composition, GPU choice, timeline zoom, AI features |
| **Import** | copying media into the project and the folders a project may read from |
| **MIDI** | allow MIDI, devices, learning keys for play and stop; needs a browser with Web MIDI |
| **Shortcuts** | the key preset (for example the keys of another editor) and your own keys |
| **Appearance** | theme (Dark, Light, Midnight, System, Crazy You, Custom), text size and font |
| **Audio** | input and output devices and latency |
| **Transcription** | which service turns speech into text; the hosted services need sign-in and credits: [Transcription](./Transcription.md) |
| **Native Helper** | the optional helper program on your computer: [Native Helper](./Native-Helper.md) |
| **Integrations** | an optional YouTube key |

**Preview Resolution** (Full, Half, Quarter) makes the preview lighter on the graphics card; it does not change the export. **Default Resolution** sets the size of new compositions: 1080p, 1440p, 4K, 9:16 or your own.

## Technical details

Where the project is saved: `src/services/project/saveLocations.ts` (folder levels, last save time from the newest history entry) and `src/components/common/toolbar/ToolbarSaveLocations.tsx`, `ToolbarProjectPath.tsx`. Parent folders: `src/services/project/core/projectParents.ts` keeps their handles in the browser database (keys `projectsFolder` and `projectParent:<id>`, never in project data), accepts one only when `FileSystemDirectoryHandle.resolve()` confirms it holds the project, picks the longest match, and `allowProjectFolder()` asks the parent first (once per session) and fetches the project folder again through the resolved names; `folderAccessResume.ts`, `ProjectCoreService.requestPendingPermission()` and `recentProjectOpening.ts` use it. The helper path: `src/services/project/projectPathFromHelper.ts` (marker file, helper `locate`, only for the writing tab; kept in localStorage per repository and location). The entered path: `src/services/project/enteredProjectPath.ts` (check, localStorage per repository and location) and `src/components/common/toolbar/ProjectPathEntry.tsx`. No browser API gives a page a folder's full path: the File System Standard says a locator's path is "not expected to be shared in their entirety with the website process" (https://fs.spec.whatwg.org/, §2.1), a dropped folder's `FileSystemEntry.fullPath` is relative to a virtual root of the drop (https://wicg.github.io/entries-api/), and dropped files add no `text/uri-list` (https://html.spec.whatwg.org/multipage/dnd.html). A pasted copied folder is a File without a path: Chromium offers only `Files` when the clipboard holds files and drops the text with the path (`content/browser/renderer_host/clipboard_host_impl.cc`, crbug.com/1214108). "Copy as path" puts the path on the clipboard as text alone, which does arrive. The recorded path: `src/services/project/projectPathFile.ts`; archives carry only the paths of `isArchivedRepositoryPath()` in `archiveTransport.ts`, so `.masterselects/local/` stays out. The toolbar button is `ToolbarAddPath.tsx`; places of new projects are kept by `keepProjectParent()` from `rememberProjectParent()`. Tests: `projectParents`, `projectPathFromHelper`, `projectPathEntry`, `toolbarAddPath`, `projectPathFile`, `useProjectPlacePathFile`, `saveLocations`, `toolbarProjectPath`, `projectDirectoryPersistence`.

[Menu Bar](./UI-Panels-Internals.md#menu-bar) · [Settings Dialog](./UI-Panels-Internals.md#settings-dialog) · [Resolution Settings](./UI-Panels-Internals.md#resolution-settings) · [MIDI Control](./UI-Panels-Internals.md#midi-control)
