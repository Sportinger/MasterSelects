[Back to The editor window](./UI-Panels.md)

# Menus and settings

The menu bar holds everything about the project as a whole: open and save, settings, panels, output windows and help. The settings themselves sit in one dialog under **Edit → Settings...**.

## The menus

| Menu | Holds |
|---|---|
| **File** | New Project, Open Project, Open Recent, Save now, Duplicate project, Export .msproj archive, Rename Project, Project Info, Clear All Cache & Reload |
| **Edit** | Copy, Paste, Settings |
| **View** | Panels and Layouts: [Layouts and panels](./UI-Layouts.md) |
| **Output** | New Output Window, Open Output Manager, Active Outputs: [More previews and screens](./Preview-Screens.md) |
| **Info** | Version, About, Documentation, Help, Social, Tutorials, Legal |

| Key | Does |
|---|---|
| **Ctrl+N** | New Project |
| **Ctrl+O** | Open Project |
| **Ctrl+S** | Save now |
| **Ctrl+Shift+S** | Duplicate project |

## Saving

You do not have to save: every change is written a moment after you make it. **Save now** waits until everything is written. **Project Info** shows whether the last changes are safe, and **History** keeps named versions. More: [Project Persistence](./Project-Persistence.md).

### Where your project is saved

The middle of the top bar always shows the open project's name, the folders above it where they are known, and small signs for where it lives: a folder, this browser, the cloud. Point at it, or at **Saved** on the right, and a small window lists every place: **Folder on this device**, **This browser** and **Cloud**, each with its state (Saved, Saving…, No access to the folder, Not connected) and when it was last saved. A place that does not hold this project says **Not here**, so you also see where it is not.

How many folders you see depends on how the project was opened:

- **A folder you picked:** the browser only tells MasterSelects the folder's name, never its full path. If you created the project inside your projects folder, that folder shows too: two levels.
- **Through the MasterSelects helper on this computer:** the real path is known; the last three folders show.
- **In this browser:** there is no folder; the bar shows the name and the browser sign.

Click **Saved** while it says Saved, or click the project name, and the window stays open; **Save now** sits at its bottom. When **Saved** shows a problem (Save failed, Access paused, Project files missing), its click still does the rescue (try again, allow access, Save As) as before.

## Help

**Info → Help** holds **Chat with dev**, **Leave note** and **Write issue**. The Info button shows **+1** while a reply from the developer is unread. **Info → Tutorials → Workspace Tour** walks you through the editor.

## Settings

**Edit → Settings...** has these pages:

| Page | Holds |
|---|---|
| **General** | copying media into the project, preview resolution, default size and frame rate of new compositions, GPU choice, timeline zoom, AI features |
| **Import** | copying media into the project and the folders a project may read from |
| **MIDI** | allow MIDI, devices, learning keys for play and stop |
| **Shortcuts** | the key preset (for example the keys of another editor) and your own keys |
| **Appearance** | theme (Dark, Light, Midnight, System, Crazy You, Custom), text size and font |
| **Audio** | input and output devices and latency |
| **Transcription** | which service turns speech into text: [AI chat](./AI-Integration.md) |
| **Native Helper** | the optional helper program on your computer: [Native Helper](./Native-Helper.md) |
| **Integrations** | an optional YouTube key |

**Preview Resolution** (Full, Half, Quarter) makes the preview lighter on the graphics card; it does not change the export. **Default Resolution** sets the size of new compositions: 1080p, 1440p, 4K, 9:16 or your own.

## Technical details

Where the project is saved: `src/services/project/saveLocations.ts` (folder levels, last save time from the newest history entry) and `src/components/common/toolbar/ToolbarSaveLocations.tsx`, `ToolbarProjectPath.tsx`. A picked folder's parent is shown only when `FileSystemDirectoryHandle.resolve()` confirms it holds the project.

[Menu Bar](./UI-Panels-Internals.md#menu-bar) · [Settings Dialog](./UI-Panels-Internals.md#settings-dialog) · [Resolution Settings](./UI-Panels-Internals.md#resolution-settings) · [MIDI Control](./UI-Panels-Internals.md#midi-control)
